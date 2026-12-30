#!/usr/bin/env bash
# 운영 서버 배포 (#163). 설명과 처음 설정하는 순서는 deploy/README.md 7번.
#
#   ~/bookshelf-calendar/deploy/deploy.sh            # 서버에서 직접: 지금의 main을 배포
#   GitHub Actions(ssh)                               # 검사한 커밋 번호를 넘긴다. main이 그 커밋일 때만 배포
#
# - 하나라도 실패하면 바로 멈춘다. 자동으로 되돌리지 않는다 (DB 마이그레이션이 이미 적용됐을 수 있다)
# - 화면(공개되는 Actions 로그)에는 단계 이름과 성공·실패만 쓴다. 자세한 로그는 서버의 ~/deploy-logs/deploy.log
# - 볼륨은 건드리지 않는다 (down -v, volume prune 금지)
set -euo pipefail

STEP="준비"
PARTIAL=""

say() { printf '%s\n' "$*" >&3 || true; }

step() {
  STEP="$1"
  say "▶ $STEP"
  printf '\n===== %s %s\n' "$(date '+%F %T')" "$STEP"
}

fail() {
  say "  $1"
  printf '실패: %s\n' "$1"
  exit 1
}

on_exit() {
  local code=$?
  if [ -n "$PARTIAL" ]; then rm -f "$PARTIAL"; fi
  if [ "$code" -ne 0 ]; then say "✗ 배포 실패 (단계: $STEP). 자세한 로그는 서버의 ~/deploy-logs/deploy.log"; fi
}

compose() { docker compose -f deploy/docker-compose.yml "$@"; }

# 응답 코드만 돌려준다. 서버 자신에게 바로 물어본다 (인증서 검사는 그대로 한다)
http_code() {
  curl -s -o /dev/null -w '%{http_code}' --max-time 5 --resolve "$1:443:127.0.0.1" "https://$1$2" || true
}

# 실행 중에 git pull로 이 파일이 바뀌어도 안전하게, 전체를 함수로 읽어 둔 뒤 실행한다
main() {
  local log_dir="$HOME/deploy-logs" backup_dir="$HOME/db-backups"
  local history="$HOME/deploy-logs/deployed.log"
  local wanted branch changes domain backup target last home_code api_code deadline

  umask 022
  exec 3>&1
  (umask 077 && mkdir -p "$log_dir" "$backup_dir" && touch "$log_dir/deploy.log")
  # docker가 ssh의 입력을 읽지 않게 막고, 화면 대신 로그 파일에 쓴다
  exec </dev/null >>"$log_dir/deploy.log" 2>&1
  # ssh 연결이 끊겨도 배포를 중간에 멈추지 않는다
  trap '' HUP PIPE
  trap on_exit EXIT
  export GIT_TERMINAL_PROMPT=0

  step "1/8 배포할 수 있는 상태인지 확인"
  exec 9>"$log_dir/deploy.lock"
  flock -n 9 || fail "이미 배포 중입니다"
  cd "$(dirname "${BASH_SOURCE[0]}")/.."
  # 배포용 키로 접속하면 Actions가 보낸 커밋 번호가 여기에 들어온다. 명령으로 실행하지 않고 형식만 확인한다
  wanted="${SSH_ORIGINAL_COMMAND:-}"
  if [ -n "$wanted" ] && ! [[ "$wanted" =~ ^[0-9a-f]{40}$ ]]; then fail "커밋 번호 형식이 아닙니다"; fi
  branch="$(git rev-parse --abbrev-ref HEAD)"
  [ "$branch" = "main" ] || fail "서버의 브랜치가 main이 아닙니다"
  changes="$(git status --porcelain)"
  [ -z "$changes" ] || fail "서버에 커밋되지 않은 변경이 있습니다"
  domain="$(sed -n 's/^DOMAIN=//p' deploy/.env | tail -n 1 | tr -d "\"' \r")"
  [ -n "$domain" ] || fail "deploy/.env에 DOMAIN이 없습니다"
  git fetch origin main
  target="$(git rev-parse FETCH_HEAD)"
  if [ -n "$wanted" ] && [ "$wanted" != "$target" ]; then
    fail "검사한 커밋이 지금의 main과 다릅니다. Actions에서 Deploy를 수동 실행하세요"
  fi

  step "2/8 DB 백업"
  backup="$backup_dir/bookshelf-$(date '+%Y%m%d-%H%M%S').sql"
  PARTIAL="$backup.partial"
  # umask 077은 괄호 안(백업 파일)에만 적용된다. 명령은 노션 'DB 백업' 4번과 같다
  # shellcheck disable=SC2016  # 비밀번호는 컨테이너 안에서만 펼친다
  (
    umask 077
    compose exec -T mysql sh -c 'exec mysqldump -uroot -p"$MYSQL_ROOT_PASSWORD" --single-transaction "$MYSQL_DATABASE"' >"$PARTIAL"
  ) || fail "DB를 저장하지 못했습니다"
  [[ "$(tail -n 1 "$PARTIAL")" == *"Dump completed"* ]] || fail "백업이 끝까지 저장되지 않았습니다"
  mv "$PARTIAL" "$backup"
  PARTIAL=""

  step "3/8 main 받기"
  umask 022
  git pull --ff-only origin main
  [ "$(git rev-parse HEAD)" = "$target" ] || fail "받은 코드가 확인한 커밋과 다릅니다"

  step "4/8 이미지 빌드"
  compose build || fail "빌드하지 못했습니다. 지금 서비스는 그대로 돌고 있습니다"

  step "5/8 새 버전으로 바꾸기"
  compose up -d --no-build

  step "6/8 Caddyfile 확인"
  # 파일 하나만 마운트해서, git이 파일을 새로 만들면 컨테이너는 옛 파일을 계속 본다. 그래서 다시 만든다.
  # 마지막으로 성공한 배포와 비교한다 (지난 배포가 코드를 받은 뒤 실패했어도 놓치지 않게). 기록이 없으면 바뀐 것으로 본다
  last=""
  if [ -f "$history" ]; then last="$(tail -n 1 "$history" | awk '{print $NF}')"; fi
  if [ -n "$last" ] && git diff --quiet "$last" HEAD -- deploy/Caddyfile; then
    say "  바뀌지 않음"
  else
    compose up -d --no-build --no-deps --force-recreate caddy
    say "  caddy를 다시 만듦"
  fi

  step "7/8 응답 확인 (최대 3분)"
  deadline=$((SECONDS + 180))
  while :; do
    home_code="$(http_code "$domain" /)"
    api_code="$(http_code "$domain" /api/me)"
    printf '첫 화면 %s, /api/me %s\n' "$home_code" "$api_code"
    if [ "$home_code" = "200" ] && [ "$api_code" = "401" ]; then break; fi
    [ "$SECONDS" -lt "$deadline" ] || fail "서비스가 응답하지 않습니다 (첫 화면 $home_code, /api/me $api_code)"
    sleep 5
  done
  printf '%s %s\n' "$(date '+%F %T')" "$target" >>"$history"

  step "8/8 옛 이미지 정리"
  docker image prune -f

  say "✓ 배포 완료 (${target:0:7})"
}

main "$@"; exit
