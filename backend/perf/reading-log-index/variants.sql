-- 이슈 #48 비교할 reading_log 인덱스 구성. measure.sh가 "-- variant: X" 블록을 골라 실행한다
-- 실행 전에 measure.sh가 reading_log의 보조 인덱스를 uk_reading_log_cycle_id_read_date(운영과 같은 UNIQUE)만 남기고 모두 지운다
-- 그래서 블록에는 "추가할 인덱스"만 적는다 (어느 순서로 실행해도 같은 상태가 된다)

-- variant: A
-- 인덱스 없음 (기준선). 추가하지 않는다

-- variant: B
ALTER TABLE reading_log ADD INDEX idx_perf_user_id (user_id);

-- variant: C
ALTER TABLE reading_log ADD INDEX idx_reading_log_user_id_read_date (user_id, read_date);

-- variant: D
ALTER TABLE reading_log ADD INDEX idx_perf_read_date_user_id (read_date, user_id);
