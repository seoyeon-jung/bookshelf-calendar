#!/usr/bin/env bash
# 사용: ./scripts/blind-review.sh [비교 브랜치, 기본 main]
set -e
BASE=${1:-main}
OUT=../_blind-review
mkdir -p "$OUT"
git diff "$BASE"...HEAD > "$OUT/diff.txt"
cd "$OUT"
cat diff.txt | claude -p "너는 이 프로젝트를 처음 보는 시니어 백엔드 개발자다. 입력으로 주어지는 diff만 보고 리뷰해라. 가독성, 이름, 버그 가능성, 설명 없이는 의도를 알 수 없는 부분을 찾고, 각 항목에 파일과 줄을 적어라." > review.md
echo "→ $OUT/review.md"