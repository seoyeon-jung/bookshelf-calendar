#!/usr/bin/env bash
# 배포 전 DB 백업 파일 지우기 (#163). 서버의 cron이 매일 실행한다 (deploy/README.md 7번).
# 처리방침의 "백업은 최대 7일"을 지키도록 5일이 지나면 지운다. cron이 하루 빠져도 7일을 넘지 않는다.
# deploy.sh가 만든 이름의 파일만 지운다.
set -euo pipefail

backup_dir="$HOME/db-backups"
[ -d "$backup_dir" ] || exit 0

# -mtime +4 = 만든 지 5일(120시간) 이상
find "$backup_dir" -maxdepth 1 -type f \
  \( -name 'bookshelf-[0-9]*-[0-9]*.sql' -o -name 'bookshelf-[0-9]*-[0-9]*.sql.partial' \) \
  -mtime +4 -delete
