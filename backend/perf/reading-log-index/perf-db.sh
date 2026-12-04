#!/usr/bin/env bash
# 이슈 #48 측정 전용 MySQL 컨테이너. 개발 DB(bookshelf-mysql)와 완전히 분리한다.
# 사용: ./perf-db.sh up | schema | seed | restart | sql | down
#   up      : 컨테이너 시작 (root 비밀번호는 매번 새로 만들어 컨테이너 환경변수로만 넘긴다. 파일에 남기지 않는다)
#   schema  : V1__init.sql을 그대로 넣는다 (Flyway 없이, 운영과 같은 DDL)
#   seed    : seed.sql로 더미 데이터 생성 (약 300만 행)
#   restart : cold 측정용 재시작 (buffer pool 비움)
#   sql     : 표준입력의 SQL을 perf 스키마에서 실행
#   down    : 컨테이너와 익명 볼륨 삭제 (이미지는 남긴다)
set -euo pipefail
export MSYS_NO_PATHCONV=1

NAME=bookshelf-perf-mysql
HERE=$(cd "$(dirname "$0")" && pwd)
V1="$HERE/../../src/main/resources/db/migration/V1__init.sql"

perf_sql() {
	# 비밀번호는 컨테이너 안 환경변수에서 MYSQL_PWD로 넘긴다 (명령줄 -p 경고 없음, 호스트 파일에 남지 않음)
	docker exec -i "$NAME" sh -c 'MYSQL_PWD="$MYSQL_ROOT_PASSWORD" mysql -uroot --default-character-set=utf8mb4 "$@" perf' -- "$@"
}

wait_ready() {
	for _ in $(seq 1 60); do
		if docker exec "$NAME" sh -c 'MYSQL_PWD="$MYSQL_ROOT_PASSWORD" mysql -uroot -e "SELECT 1" perf' >/dev/null 2>&1; then
			return 0
		fi
		sleep 2
	done
	echo "MySQL이 준비되지 않았습니다" >&2
	exit 1
}

case "${1:-}" in
	up)
		docker run -d --name "$NAME" \
			-e MYSQL_ROOT_PASSWORD="$(openssl rand -hex 16)" \
			-e MYSQL_DATABASE=perf \
			-e TZ=Asia/Seoul \
			-p 3307:3306 \
			mysql:8.4 \
			--innodb-buffer-pool-size=128M \
			--innodb-buffer-pool-load-at-startup=OFF \
			--innodb-buffer-pool-dump-at-shutdown=OFF \
			--performance-schema-consumer-events-statements-history-long=ON >/dev/null
		wait_ready
		echo "$NAME ready"
		;;
	schema)
		perf_sql < "$V1"
		echo "schema ok"
		;;
	seed)
		time perf_sql < "$HERE/seed.sql"
		;;
	restart)
		docker restart "$NAME" >/dev/null
		wait_ready
		;;
	sql)
		shift
		perf_sql "$@"
		;;
	down)
		docker rm -f -v "$NAME" >/dev/null
		echo "$NAME removed"
		;;
	*)
		sed -n '2,10p' "$0"
		exit 1
		;;
esac
