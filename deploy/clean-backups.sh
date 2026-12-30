#!/usr/bin/env bash
# 배포 전 DB 백업 파일 지우기 (#163). 서버의 cron이 매일 실행한다 (deploy/README.md 7번).
# 2일이 지나면 지운다 (매일 실행하면 최대 3일). 이 파일은 서버 디스크의 GCP 스냅샷에도 함께 찍히므로,
# 스냅샷 보관 기간(4일)과 더해서 처리방침의 "백업은 최대 7일"을 넘지 않아야 한다. 둘 중 하나만 늘리지 않는다.
# deploy.sh가 만든 이름의 파일만 지운다.
set -euo pipefail

backup_dir="$HOME/db-backups"
[ -d "$backup_dir" ] || exit 0

# -mtime +1 = 만든 지 2일(48시간) 이상
find "$backup_dir" -maxdepth 1 -type f \
  \( -name 'bookshelf-[0-9]*-[0-9]*.sql' -o -name 'bookshelf-[0-9]*-[0-9]*.sql.partial' \) \
  -mtime +1 -delete
