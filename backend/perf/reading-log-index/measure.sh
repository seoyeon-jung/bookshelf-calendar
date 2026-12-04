#!/usr/bin/env bash
# 이슈 #48 인덱스 구성별 캘린더 쿼리 측정
# 사용: ./measure.sh <A|B|C|D>        인덱스를 바꾸고 EXPLAIN / EXPLAIN ANALYZE / Handler / warm 10회 측정
#       ./measure.sh <A|B|C|D> cold   인덱스는 그대로 두고, 사용자마다 컨테이너 재시작 후 첫 실행 1회 (참고값)
#       ./measure.sh <A|B|C|D> single (보조) 조인 없이 reading_log만 user_id + 날짜로 읽는 쿼리. user_book 경유 경로가 없을 때의 인덱스 효과
# 결과: out/<안>-<사용자유형>.txt (원본), out/summary.tsv (안, 유형, 모드, 반환 행, 중앙값 ms, p90 ms)
set -euo pipefail
export MSYS_NO_PATHCONV=1

HERE=$(cd "$(dirname "$0")" && pwd)
DB="$HERE/perf-db.sh"
OUT="$HERE/out"
mkdir -p "$OUT"

VARIANT=${1:?안(A|B|C|D)을 지정하세요}
MODE=${2:-warm}

# 측정 대상: 사용자 유형별 1명 × 2026년 7월 (CalendarQueryService.findMonth처럼 전월 마지막 날 ~ 다음 달 첫날)
# 7월은 세 유형 모두 기록이 있는 달이다 (seed 공식상 2026-11은 마지막 책들이 끝난 뒤라 기록이 거의 없다)
USERS="heavy:5000 medium:5001 light:5004"
FROM=2026-06-30
TO=2026-08-01
WARMUP=2
RUNS=10

# 운영 코드(ReadingLogRepository.findCalendarRows)가 Hibernate로 만드는 SQL 그대로. ?만 값으로 바꿨다
query() {
	echo "select rl1_0.read_date,rl1_0.start_page,rl1_0.end_page,c1_0.cycle_no,ub1_0.id,b1_0.id,b1_0.source,b1_0.yes24_item_id,b1_0.custom_title,b1_0.custom_page_count from reading_log rl1_0 join reading_cycle c1_0 on c1_0.id=rl1_0.cycle_id join user_book ub1_0 on ub1_0.id=c1_0.user_book_id join book b1_0 on b1_0.id=ub1_0.book_id where rl1_0.user_id=$1 and ub1_0.user_id=$1 and rl1_0.read_date between '$FROM' and '$TO' order by rl1_0.read_date,ub1_0.id,c1_0.cycle_no"
}

# 보조: 캘린더 쿼리에서 조인을 뺀 reading_log 단독 조회 (timing_sql이 고르도록 select rl1_0으로 시작한다)
single_query() {
	echo "select rl1_0.read_date,rl1_0.cycle_id,rl1_0.start_page,rl1_0.end_page from reading_log rl1_0 where rl1_0.user_id=$1 and rl1_0.read_date between '$FROM' and '$TO' order by rl1_0.read_date"
}

timing_sql() {
	echo "SELECT CONCAT('T', CHAR(9), ROUND(TIMER_WAIT / 1000000000, 3), CHAR(9), ROWS_SENT, CHAR(9), ROWS_EXAMINED) FROM performance_schema.events_statements_history_long WHERE THREAD_ID = PS_CURRENT_THREAD_ID() AND SQL_TEXT LIKE 'select rl1_0%' ORDER BY EVENT_ID;"
}

# 정렬한 ms 목록 → "중앙값 p90" (p90은 nearest-rank: 10개 중 9번째)
stats() {
	sort -n | awk '{ v[NR] = $1 } END { m = (NR % 2) ? v[(NR + 1) / 2] : (v[NR / 2] + v[NR / 2 + 1]) / 2; r = int(0.9 * NR + 0.999999); printf "%.3f\t%.3f", m, v[r] }'
}

apply_variant() {
	local drops
	drops=$("$DB" sql -N <<-SQL
		SELECT GROUP_CONCAT(DISTINCT CONCAT('DROP INDEX ', INDEX_NAME)) FROM information_schema.STATISTICS
		WHERE TABLE_SCHEMA = 'perf' AND TABLE_NAME = 'reading_log'
		  AND INDEX_NAME NOT IN ('PRIMARY', 'uk_reading_log_cycle_id_read_date');
	SQL
	)
	if [ "$drops" != "NULL" ]; then
		echo "ALTER TABLE reading_log $drops;" | "$DB" sql
	fi
	awk -v v="-- variant: $VARIANT" '$0 == v { on = 1; next } /^-- variant:/ { on = 0 } on' "$HERE/variants.sql" | "$DB" sql
	"$DB" sql -N -e "ANALYZE TABLE users, book, user_book, reading_cycle, reading_log" >/dev/null
	echo "== $VARIANT 인덱스"
	"$DB" sql -e "SHOW INDEX FROM reading_log" | awk '{ print $3, $4, $5, $7 }'
}

measure_warm() {
	local type=$1 user=$2 q file
	if [ "$MODE" = "single" ]; then
		q=$(single_query "$user")
		file="$OUT/$VARIANT-$type-single.txt"
	else
		q=$(query "$user")
		file="$OUT/$VARIANT-$type.txt"
	fi
	{
		echo "# 안 $VARIANT / $type (user_id=$user) / $FROM ~ $TO"
		echo "## SHOW INDEX FROM reading_log"
		"$DB" sql -e "SHOW INDEX FROM reading_log"
		echo "## EXPLAIN"
		"$DB" sql -e "EXPLAIN $q"
		echo "## EXPLAIN FORMAT=TREE"
		"$DB" sql -N -r -e "EXPLAIN FORMAT=TREE $q"
		echo "## EXPLAIN ANALYZE"
		"$DB" sql -N -r -e "EXPLAIN ANALYZE $q"
		echo "## Handler_read (쿼리 1회)"
		"$DB" sql -e "FLUSH STATUS; $q; SHOW SESSION STATUS LIKE 'Handler_read%';" | grep -i handler_read
	} > "$file"

	local sql=""
	for _ in $(seq 1 $WARMUP); do sql+="$q;"$'\n'; done
	sql+="TRUNCATE TABLE performance_schema.events_statements_history_long;"$'\n'
	for _ in $(seq 1 $RUNS); do sql+="$q;"$'\n'; done
	sql+="$(timing_sql)"
	local timings
	timings=$(echo "$sql" | "$DB" sql -N -r | grep "^T" | cut -f2-)
	{
		echo "## warm $RUNS회 (ms, rows_sent, rows_examined)"
		echo "$timings"
	} >> "$file"
	local rows st
	rows=$(echo "$timings" | head -1 | cut -f2)
	st=$(echo "$timings" | cut -f1 | stats)
	printf "%s\t%s\t%s\t%s\t%s\n" "$VARIANT" "$type" "$MODE" "$rows" "$st" | tee -a "$OUT/summary.tsv"
}

measure_cold() {
	local type=$1 user=$2 q t
	q=$(query "$user")
	"$DB" restart
	t=$(printf "%s;\n%s\n" "$q" "$(timing_sql)" | "$DB" sql -N -r | grep "^T" | cut -f2-)
	echo "## cold 1회 (재시작 직후, ms, rows_sent, rows_examined)" >> "$OUT/$VARIANT-$type.txt"
	echo "$t" >> "$OUT/$VARIANT-$type.txt"
	printf "%s\t%s\tcold\t%s\t%s\t-\n" "$VARIANT" "$type" "$(echo "$t" | cut -f2)" "$(echo "$t" | cut -f1)" | tee -a "$OUT/summary.tsv"
}

if [ "$MODE" != "cold" ]; then
	apply_variant
fi
for pair in $USERS; do
	if [ "$MODE" = "cold" ]; then
		measure_cold "${pair%%:*}" "${pair##*:}"
	else
		measure_warm "${pair%%:*}" "${pair##*:}"
	fi
done
