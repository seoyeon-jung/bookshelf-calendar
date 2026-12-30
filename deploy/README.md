# 운영 배포 (GCP Compute Engine + docker compose + Caddy + DuckDNS)

구성: `mysql`(8.4, 외부 포트 없음) + `backend`(Spring Boot, prod 프로필, 외부 포트 없음) + `caddy`(80/443, HTTPS 자동, 프론트 정적 파일).
이미지는 서버(x86_64)에서 직접 빌드한다. 배포 브랜치는 `main`이다 (develop → main PR 머지 후).

## 1. 서버 준비

1. GCP 무료 체험(크레딧 $300, 90일) 가입 → 프로젝트 생성
   - **결제 > 예산 및 알림**에서 예산 알림을 건다 (예: $10, $50). 무료 체험은 직접 유료로 업그레이드하기 전에는 자동 결제되지 않는다
2. Compute Engine > VM 인스턴스 > 인스턴스 만들기
   - 리전: **asia-northeast3 (서울)**
   - 머신: **E2 / e2-standard-2 (vCPU 2, 메모리 8GB)** (gradle 빌드 + MySQL + JVM이 함께 돈다. 최소 6GB)
   - 부팅 디스크: **Ubuntu 24.04 LTS (x86/64)**, 30GB
   - 방화벽: **HTTP 트래픽 허용**, **HTTPS 트래픽 허용** 체크. 3306·8080 규칙은 만들지 않는다
3. 외부 IP 고정: VPC 네트워크 > IP 주소에서 VM의 임시(Ephemeral) 외부 IP를 **고정(Static)으로 승격**한다. 고정하지 않으면 VM을 재시작할 때 IP가 바뀌어 DuckDNS를 다시 바꿔야 한다
4. 접속: VM 목록의 **SSH** 버튼(브라우저 SSH). Ubuntu 이미지는 OS 방화벽(ufw)이 꺼져 있어 VPC 방화벽만 열면 된다
5. Docker Engine + compose 플러그인 설치 (docs.docker.com의 Ubuntu apt 저장소 방법), 그다음
   ```bash
   sudo usermod -aG docker $USER   # SSH 창을 닫고 다시 접속
   docker compose version
   ```

## 2. 도메인 (DuckDNS)

1. duckdns.org에서 서브도메인을 만들고 IP를 인스턴스 공인 IP로 지정
2. **IP 반영을 `nslookup <서브도메인>.duckdns.org`로 확인한 뒤에** compose up 한다.
   DNS가 반영되기 전에 띄우면 Let's Encrypt 발급이 실패하고, 실패가 반복되면 재시도 제한에 걸린다

## 3. 코드·비밀값

```bash
git clone <저장소 주소> bookshelf-calendar
cd bookshelf-calendar
git checkout main
cp deploy/.env.example deploy/.env
chmod 600 deploy/.env
vi deploy/.env   # DOMAIN(https:// 없이), DB_*, KAKAO_*, YES24_API_KEY
```

- `deploy/.env`는 커밋하지 않는다 (`.gitignore`의 `**/.env`)
- YES24 키에 **호출 IP 제한(허용 IP 등록)이 있는지** YES24 개발자 콘솔에서 확인한다. 있으면 서버 공인 IP를 등록한다

## 4. 빌드·실행

저장소 루트에서:

```bash
docker compose -f deploy/docker-compose.yml up -d --build
docker compose -f deploy/docker-compose.yml logs -f
```

- backend 로그: `The following 1 profile is active: "prod"`, Flyway `Successfully applied`, `Started BackendApplication`
- caddy 로그: 인증서 발급(`certificate obtained successfully`)
- 업데이트: 7번의 자동 배포, 또는 서버에서 `~/bookshelf-calendar/deploy/deploy.sh`
- **`caddy-data` 볼륨은 지우지 않는다** (`down -v` 금지). 인증서가 들어 있어 지우면 재발급하고 발급 제한에 걸릴 수 있다. `mysql-data`도 마찬가지로 독서 기록이 들어 있다

### 메모리가 작을 때 (6GB 미만 머신을 쓸 경우)

서버에서 gradle 빌드가 메모리 부족으로 실패하면, jar는 CPU 아키텍처와 무관하므로 로컬에서 `cd backend && ./gradlew bootJar`로 만든 jar를 서버로 옮겨 실행 단계만 쓰는 방법이 있다. 이 경우 Dockerfile을 jar 복사용으로 바꿔야 하므로 필요할 때 따로 작업한다 (기본은 서버 빌드).

## 5. 카카오 디벨로퍼스 등록

- 앱 > 플랫폼 > Web 사이트 도메인: `https://<DOMAIN>`
- 카카오 로그인 > Redirect URI: `https://<DOMAIN>/login/oauth2/code/kakao`
  (backend가 `X-Forwarded-Proto`로 https 주소를 만든다: `server.forward-headers-strategy: framework`)

## 6. 배포 뒤 확인 목록

휴대폰 웹에서:

- [ ] 카카오 로그인 → 검색 → 담기 → 기록 → 책장 → 연간 책장 → 공유 이미지 → 로그아웃
- [ ] 아무 화면에서나 새로고침해도 404가 아님

서버·외부에서:

- [ ] MySQL 3306이 외부에서 닫힘: 다른 네트워크에서 `nc -vz <DOMAIN> 3306` 실패, `docker compose -f deploy/docker-compose.yml ps`에서 mysql에 `0.0.0.0:` 공개 포트 없음
- [ ] `/dev` 404: `curl -s -o /dev/null -w '%{http_code}' https://<DOMAIN>/dev/login` → `404` (Caddy에서 차단)
- [ ] backend에도 개발 로그인 없음: `docker compose -f deploy/docker-compose.yml exec caddy wget -S -O- http://backend:8080/dev/login` → `401` (local 프로필 전용 체인이 없어 인증 필요 경로가 됨)
- [ ] 로그에 YES24 상품 정보가 없음: 검색·책장 조회 뒤 `docker compose -f deploy/docker-compose.yml logs backend | grep -c '<검색한 책 제목>'` → `0`

## 7. 자동 배포 (#163)

main에 병합되면 GitHub Actions가 CI와 같은 검사를 한 뒤 SSH로 접속해 `deploy/deploy.sh`를 실행한다. 문서(`*.md`, `docs/`)만 바뀌면 배포하지 않는다.
순서: 상태 확인 → DB 백업 → main 받기 → 빌드 → 교체 → Caddyfile 확인 → 응답 확인(최대 3분) → 옛 이미지 정리. 하나라도 실패하면 멈추고, 자동으로 되돌리지 않는다. 교체할 때 잠깐 끊긴다.

> **설정이 끝나면 main 병합이 곧 배포다.** 병합 전에 노션 '배포 전 체크리스트'를 먼저 확인한다.
> main에 올릴 수 있는 사람은 서버에서 코드를 실행할 수 있는 것과 같다. GitHub 계정의 2단계 인증을 켜고, main은 PR로만 병합한다.

### 7-1. 배포 전용 SSH 키 만들기 — [내 컴퓨터]

```bash
ssh-keygen -t ed25519 -N "" -C "github-actions-deploy" -f ~/.ssh/bookshelf_deploy
cat ~/.ssh/bookshelf_deploy.pub
```

화면에 나온 공개키(`.pub`) 한 줄을 복사한다. `.pub`이 없는 파일이 개인키다. 화면에 띄우거나 채팅, 노션, 커밋에 넣지 않는다.

### 7-2. 서버에 공개키 등록 — [서버]

`~/.ssh/authorized_keys`가 아니라 **`authorized_keys2`**에 넣는다. GCP 문서에 따르면 `authorized_keys`에 직접 넣은 키는 VM의 게스트 에이전트가 덮어쓸 수 있다. Ubuntu의 sshd는 두 파일을 모두 읽는다.

```bash
sudo sshd -T | grep -i authorizedkeysfile   # .ssh/authorized_keys2가 보여야 한다
curl -s -H "Metadata-Flavor: Google" "http://metadata.google.internal/computeMetadata/v1/project/attributes/enable-oslogin"; echo
curl -s -H "Metadata-Flavor: Google" "http://metadata.google.internal/computeMetadata/v1/instance/attributes/enable-oslogin"; echo
```

`authorized_keys2`가 안 보이거나, 뒤의 두 명령 중 하나라도 `TRUE`(OS Login 켜짐)면 여기서 멈추고 방법을 다시 정한다. 404나 `FALSE`면 계속한다.

```bash
mkdir -p ~/.ssh && chmod 700 ~/.ssh
PUBKEY='여기에 7-1의 공개키 한 줄'
echo "restrict,command=\"$HOME/bookshelf-calendar/deploy/deploy.sh\" $PUBKEY" >> ~/.ssh/authorized_keys2
chmod 600 ~/.ssh/authorized_keys2
cat ~/.ssh/authorized_keys2        # restrict,command="/home/.../deploy.sh" ssh-ed25519 ... 한 줄
```

- `command=`: 이 키로 접속하면 무엇을 보내든 `deploy.sh`만 실행된다
- `restrict`: 터미널(`no-pty`)과 모든 포워딩을 한꺼번에 막는다

### 7-3. GitHub 설정 — [GitHub 웹] + [내 컴퓨터]

1. [GitHub 웹] Settings > Environments > New environment > `production`
2. [GitHub 웹] Deployment branches and tags > **Selected branches and tags** > `main`만 추가
3. [서버] 넣을 값을 확인한다. GCP 콘솔의 SSH 창에서 실행한다 (내 컴퓨터에서 하면 다른 값이 나온다)
   ```bash
   whoami
   IP=$(curl -s -H "Metadata-Flavor: Google" "http://metadata.google.internal/computeMetadata/v1/instance/network-interfaces/0/access-configs/0/external-ip")
   echo "$IP"
   awk -v ip="$IP" '{print ip, $1, $2}' /etc/ssh/ssh_host_ed25519_key.pub
   ```
   차례대로 `DEPLOY_USER`, `DEPLOY_HOST`(서버 고정 IP), `DEPLOY_KNOWN_HOSTS`(한 줄 전체)에 넣을 값이다
4. [내 컴퓨터] 저장소 폴더에서 Secrets를 넣는다. 값을 물으면 붙여 넣는다. 개인키는 파일에서 바로 넣어 묻지 않는다
   ```bash
   gh secret set DEPLOY_HOST --env production
   gh secret set DEPLOY_USER --env production
   gh secret set DEPLOY_KNOWN_HOSTS --env production
   gh secret set DEPLOY_SSH_KEY --env production < ~/.ssh/bookshelf_deploy
   gh variable set DEPLOY_ENABLED --body false
   ```
   `DEPLOY_ENABLED`는 Secret이 아니라 저장소 변수다. 아직 끈 상태로 둔다
5. [내 컴퓨터] 확인: `gh secret list --env production`에 4개, `gh variable list`에 `DEPLOY_ENABLED false`

### 7-4. 끈 채로 병합하고 직접 한 번 실행

1. [GitHub 웹] develop → main PR을 병합한다. Actions의 Deploy에서 검사만 돌고 `deploy`는 건너뛴다(Skipped)
2. [서버] 처음 한 번은 스크립트를 받아야 하므로 직접 `git pull` 한다
   ```bash
   cd ~/bookshelf-calendar
   git status --short && git branch --show-current   # 아무것도 없고 main
   umask 022 && git pull --ff-only
   deploy/deploy.sh
   ls -l ~/db-backups                                 # -rw------- bookshelf-날짜-시각.sql
   ```
3. [서버] 백업 파일 자동 삭제를 등록한다. 매일 스냅샷이 찍히기(UTC 19~20시) 직전에 지운다.
   `timedatectl | grep "Time zone"`이 UTC인지 먼저 보고, `Asia/Seoul`이면 아래의 `18`을 `3`으로 바꾼다. `crontab -e`에 한 줄 추가:
   ```
   30 18 * * * /bin/bash "$HOME/bookshelf-calendar/deploy/clean-backups.sh"
   ```
   2일이 지난 파일을 지운다(최대 3일). 스냅샷 보관 기간도 7-8대로 4일로 바꾼다. 손으로 만든 백업(`~/backup-before-*.sql`)은 지우지 않으니 직접 지운다
4. [내 컴퓨터] 키가 제한됐는지 확인한다. 배포하지 않고 "커밋 번호 형식이 아닙니다"가 나와야 한다
   ```bash
   ssh -i ~/.ssh/bookshelf_deploy -o IdentitiesOnly=yes 사용자@서버고정IP ls
   ```
   처음 접속할 때 나오는 지문은 [서버]의 `ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub`와 같은지 비교한다

### 7-5. 켜기 — [내 컴퓨터]

```bash
gh variable set DEPLOY_ENABLED --body true
gh workflow run deploy.yml --ref main
gh run watch
```

초록불이고 사이트가 잘 열리면, 내 컴퓨터의 개인키를 지운다: `rm ~/.ssh/bookshelf_deploy`. 다시 필요하면 새로 만든다.

### 7-6. 실패했을 때

먼저 Actions 로그에서 **멈춘 단계**를 본다. 자세한 내용은 [서버]에서만 본다. 공개 이슈나 PR에 로그를 붙이지 않는다.

```bash
tail -n 80 ~/deploy-logs/deploy.log
docker compose -f ~/bookshelf-calendar/deploy/docker-compose.yml ps
docker compose -f ~/bookshelf-calendar/deploy/docker-compose.yml logs --tail 100 backend
```

| 멈춘 곳 | 서비스 상태 | 할 일 |
|---|---|---|
| ssh 접속 | 그대로 | 22번 포트, Secrets, `authorized_keys2` 확인 |
| 1~4 (확인, 백업, 받기, 빌드) | 옛 버전 그대로 | 원인을 고치고 다시 실행. 되돌릴 것 없음 |
| 5~7 (교체, Caddyfile, 응답 확인) | **새 버전이거나 멈춤** | 로그를 보고 아래 순서로 되돌린다 |
| 8 (옛 이미지 정리) | 새 버전이 정상 | 디스크 확인: `df -h` |

"검사한 커밋이 지금의 main과 다릅니다"는 검사하는 동안 main이 바뀐 것이다. 뒤이은 배포가 없으면 Actions > Deploy > Run workflow로 실행한다.

**이전 버전으로 되돌리기**

1. [내 컴퓨터] 자동 배포를 끈다: `gh variable set DEPLOY_ENABLED --body false`
2. [서버] 돌아갈 커밋을 찾고, 그 사이에 DB 변경이 있었는지 본다
   ```bash
   cd ~/bookshelf-calendar
   tail -n 5 ~/deploy-logs/deployed.log     # 성공한 배포 기록. 이번 배포가 실패했으면 마지막 줄이 이전 버전
   git diff --stat 이전커밋 HEAD -- backend/src/main/resources/db/migration
   ```
3. DB 변경이 **없거나 칸을 더하기만** 했으면 DB는 그대로 두고 코드만 되돌린다. 칸을 지우거나 이름·형식을 바꿨으면 **멈추고** 되돌릴 방법부터 정한다
   ```bash
   git switch --detach 이전커밋
   docker compose -f deploy/docker-compose.yml build
   docker compose -f deploy/docker-compose.yml up -d --no-build
   docker compose -f deploy/docker-compose.yml up -d --no-build --no-deps --force-recreate caddy
   ```
   이 상태에서는 서버가 main이 아니라서 `deploy.sh`가 실행을 거부한다
4. DB 파일로 되살리는 것은 마지막 방법이다. **백업한 뒤에 쓴 기록이 사라지고**, 그 사이 탈퇴한 사람의 기록이 되살아난다. 노션 'DB 백업' 5번을 먼저 본다
5. 문제를 고친(또는 revert한) PR을 main까지 병합한 뒤, [서버] `git switch main` → `deploy/deploy.sh` → 잘 되면 다시 켠다

**자동 배포 끄기**: `DEPLOY_ENABLED`를 `false`로. 키가 샜을 수 있으면 [서버] `~/.ssh/authorized_keys2`에서 그 줄도 지우고 7-1부터 새로 한다. 진행 중인 배포는 멈추지 않는다.

### 7-7. 22번 포트

GitHub Actions의 접속 IP는 계속 바뀌므로, 이 방식은 22번을 모든 IP에 열어 두어야 한다.

- [GCP 콘솔] VPC 네트워크 > 방화벽: `tcp:22`를 허용하는 규칙(기본 네트워크는 `default-allow-ssh`)의 소스가 `0.0.0.0/0`인지 본다. `35.235.240.0/20`(IAP)만 있으면 Actions는 들어오지 못한다
- [내 컴퓨터] `nc -vz 서버고정IP 22`가 성공하는지 본다. 내 IP만 허용한 규칙이어도 성공하므로 콘솔 확인이 먼저다

위험: 누구나 로그인을 시도할 수 있어 무작위 대입 시도가 계속 들어오고, sshd에 취약점이 생기면 바로 노출된다. 그래서 다음을 지킨다.

- [서버] 비밀번호 로그인이 꺼져 있는지: `sudo sshd -T | grep -i passwordauthentication` → `no`
- [서버] 보안 업데이트가 자동인지: `systemctl is-enabled unattended-upgrades` → `enabled`
- 배포 키는 `deploy.sh`만 실행하게 제한한다 (7-2)

### 7-8. 백업 보관 기간: 파일 3일 + 스냅샷 4일

`~/db-backups`는 서버 디스크 안에 있어서 **GCP 스냅샷에도 함께 찍힌다**. 지운 파일도 스냅샷 안에는 남으므로, 두 기간을 더한 값이 처리방침의 "최대 7일"을 넘지 않아야 한다.

- 파일: 최대 3일 (`clean-backups.sh`가 2일이 지난 것을 매일 지운다)
- 스냅샷: **4일**. [GCP 콘솔] Compute Engine > 스냅샷 > 스냅샷 일정에서 자동 삭제 기간을 7일 → 4일로 바꾼다. 기존 일정을 고칠 수 없으면 4일짜리 일정을 새로 만들어(매일, UTC 19~20시, 저장 위치 서울) 디스크에 바꿔 연결한다
- 바꾼 뒤 스냅샷 목록에서 4일이 지난 것이 실제로 사라지는지 확인한다. 이전 일정이 만든 것이 남아 있으면 직접 지운다
- 스냅샷으로 되살릴 수 있는 기간도 4일로 짧아진다
- 손으로 만든 백업(`~/backup-before-*.sql`)도 스냅샷에 찍힌다. 3일 안에 지운다
- 보관 기간을 바꾸면 처리방침과 계정 삭제 안내의 "최대 7일"도 함께 확인한다
