-- 이슈 #48 더미 데이터. perf 컨테이너의 perf 스키마 전용 (개발 DB에서 실행하지 않는다)
-- 도서 정보 없이 식별자만 넣는다: isbn13·yes24_item_id는 가짜 일련번호, 제목·저자 등 정보 컬럼은 NULL
-- RAND()를 쓰지 않고 id 기반 공식으로 만들어서, 다시 실행해도 같은 데이터가 나온다
--
-- 분포 (사용자 1만 명, 기간 2025-01-01 ~ 2026-11-30, 미래 날짜 없음)
--   헤비   id % 10 = 0       (10%): 서재 60권 × 책당 25일 = 1,500건
--   보통   id % 10 in 1,2,3  (30%): 서재 20권 × 책당 20일 =   400건
--   라이트 그 외              (60%): 서재  5권 × 책당 10일 =    50건
--   + 재독: 서재 slot % 20 = 0 (user_book id = user_id * 100 + slot) 이고 2025-09-28 이전에 시작한 DONE 책은 365일 뒤 2회독 (같은 일수)
--
-- reading_log는 날짜 → 사용자 순으로 넣는다. 운영처럼 여러 사용자의 기록이 시간순으로 섞여 쌓이게 해서,
-- 한 사용자의 기록이 PK(클러스터드 인덱스) 상에 흩어지도록 한다 (사용자 순으로 넣으면 PK 상에 몰려서 비현실적으로 빨라진다)
--
-- 숫자 테이블과의 범위 조인(s.n < 개수)은 STRAIGHT_JOIN으로 순서를 고정한다.
-- 그냥 JOIN이면 옵티마이저가 숫자 테이블을 먼저 읽고 hash join으로 범위 조건을 걸러서 카티션 곱(10만 × 26만)이 된다

SET SESSION foreign_key_checks = 0;

-- 숫자 테이블 0 ~ 99,999
CREATE TABLE perf_digit (d INT PRIMARY KEY);
INSERT INTO perf_digit VALUES (0), (1), (2), (3), (4), (5), (6), (7), (8), (9);
CREATE TABLE perf_seq (n INT PRIMARY KEY);
INSERT INTO perf_seq
SELECT a.d + 10 * b.d + 100 * c.d + 1000 * e.d + 10000 * f.d
FROM perf_digit a, perf_digit b, perf_digit c, perf_digit e, perf_digit f;

-- users 1만 명
INSERT INTO users (id, nickname, oauth_provider, oauth_id, created_at)
SELECT n, CONCAT('perf-', n), 'kakao', CONCAT('perf-', n), '2025-01-01'
FROM perf_seq WHERE n BETWEEN 1 AND 10000;

-- book: YES24 5만 권 (식별자만) + CUSTOM 500권 (헤비 사용자 중 id % 20 = 0 인 500명이 하나씩 소유)
INSERT INTO book (id, source, isbn13, yes24_item_id, created_at)
SELECT n, 'YES24', CONCAT('979', LPAD(n, 10, '0')), 100000000 + n, '2025-01-01'
FROM perf_seq WHERE n BETWEEN 1 AND 50000;

INSERT INTO book (id, source, owner_user_id, custom_title, custom_page_count, created_at)
SELECT 50000 + n, 'CUSTOM', n * 20, CONCAT('custom-', n), 300, '2025-01-01'
FROM perf_seq WHERE n BETWEEN 1 AND 500;

-- 사용자별 프로필: 서재 권수(nb), 책당 읽은 일수(len), 시작일 흔들기(jitter 0~29일)
CREATE TABLE perf_profile (user_id BIGINT PRIMARY KEY, nb INT, len INT, jitter INT);
INSERT INTO perf_profile
SELECT id,
       CASE WHEN id % 10 = 0 THEN 60 WHEN id % 10 IN (1, 2, 3) THEN 20 ELSE 5 END,
       CASE WHEN id % 10 = 0 THEN 25 WHEN id % 10 IN (1, 2, 3) THEN 20 ELSE 10 END,
       MOD(id * 31, 30)
FROM users;

-- 서재 항목: id = user_id * 100 + slot. 책 시작일(start_day, 2025-01-01 기준 일수)을 기간에 고르게 펼친다
-- 마지막 3권은 READING (최대 10권 규칙 안), 나머지는 DONE
CREATE TABLE perf_ub (ub_id BIGINT PRIMARY KEY, user_id BIGINT, book_id BIGINT, len INT, start_day INT, status VARCHAR(10));
INSERT INTO perf_ub
SELECT p.user_id * 100 + s.n,
       p.user_id,
       CASE WHEN s.n = 0 AND p.user_id % 20 = 0 THEN 50000 + p.user_id DIV 20
            ELSE 1 + MOD(p.user_id * 7919 + s.n * 4729, 50000) END,
       p.len,
       FLOOR(s.n * (668 - p.len) / p.nb) + p.jitter,
       CASE WHEN s.n >= p.nb - 3 THEN 'READING' ELSE 'DONE' END
FROM perf_profile p STRAIGHT_JOIN perf_seq s ON s.n < p.nb;

INSERT INTO user_book (id, user_id, book_id, status, created_at)
SELECT ub_id, user_id, book_id, status, DATE_ADD('2025-01-01', INTERVAL start_day DAY)
FROM perf_ub;

-- 회독: id = user_book_id * 10 + cycle_no
CREATE TABLE perf_cycle (cycle_id BIGINT PRIMARY KEY, ub_id BIGINT, user_id BIGINT, cycle_no INT, start_day INT, len INT, done BOOLEAN);
INSERT INTO perf_cycle
SELECT ub_id * 10 + 1, ub_id, user_id, 1, start_day, len, status = 'DONE' FROM perf_ub;
INSERT INTO perf_cycle
SELECT ub_id * 10 + 2, ub_id, user_id, 2, start_day + 365, len, TRUE
FROM perf_ub WHERE ub_id % 20 = 0 AND status = 'DONE' AND start_day < 270;

INSERT INTO reading_cycle (id, user_book_id, user_id, cycle_no, started_at, finished_at, finished_precision, current_page)
SELECT cycle_id, ub_id, user_id, cycle_no,
       DATE_ADD('2025-01-01', INTERVAL start_day DAY),
       IF(done, DATE_ADD('2025-01-01', INTERVAL start_day + len - 1 DAY), NULL),
       IF(done, 'DAY', NULL),
       len * 20
FROM perf_cycle;

-- reading_log: 대량 적재 동안만 보조 인덱스·FK를 빼고, 적재 후 다시 만든다 (정렬 기반 인덱스 생성이 행마다 갱신하는 것보다 빠르다)
-- fk_reading_log_users는 다시 만들지 않는다: 안 A·D에서 (user_id, read_date) 인덱스를 지우려면 이 FK가 없어야 한다 (ERROR 1553). SELECT 실행 계획에는 영향 없음
ALTER TABLE reading_log DROP FOREIGN KEY fk_reading_log_users, DROP FOREIGN KEY fk_reading_log_reading_cycle;
ALTER TABLE reading_log DROP INDEX uk_reading_log_cycle_id_read_date, DROP INDEX idx_reading_log_user_id_read_date;

INSERT INTO reading_log (user_id, cycle_id, read_date, start_page, end_page)
SELECT c.user_id, c.cycle_id, DATE_ADD('2025-01-01', INTERVAL c.start_day + s.n DAY), s.n * 20 + 1, s.n * 20 + 20
FROM perf_cycle c STRAIGHT_JOIN perf_seq s ON s.n < c.len
ORDER BY 3, 1, 2;

ALTER TABLE reading_log
    ADD CONSTRAINT uk_reading_log_cycle_id_read_date UNIQUE (cycle_id, read_date),
    ADD INDEX idx_reading_log_user_id_read_date (user_id, read_date);
ALTER TABLE reading_log
    ADD CONSTRAINT fk_reading_log_reading_cycle FOREIGN KEY (cycle_id) REFERENCES reading_cycle (id);

DROP TABLE perf_digit, perf_seq, perf_profile, perf_ub, perf_cycle;
SET SESSION foreign_key_checks = 1;

ANALYZE TABLE users, book, user_book, reading_cycle, reading_log;

-- 확인: 행 수, 미래 날짜 없음, 고아 행 없음
SELECT 'users' t, COUNT(*) FROM users
UNION ALL SELECT 'book', COUNT(*) FROM book
UNION ALL SELECT 'user_book', COUNT(*) FROM user_book
UNION ALL SELECT 'reading_cycle', COUNT(*) FROM reading_cycle
UNION ALL SELECT 'reading_log', COUNT(*) FROM reading_log
UNION ALL SELECT 'max_read_date > 2026-11-30', COUNT(*) FROM reading_log WHERE read_date > '2026-11-30'
UNION ALL SELECT 'log user != cycle user', COUNT(*) FROM reading_log l JOIN reading_cycle c ON c.id = l.cycle_id WHERE c.user_id <> l.user_id
UNION ALL SELECT 'reading per user > 10', COUNT(*) FROM (SELECT user_id FROM user_book WHERE status = 'READING' GROUP BY user_id HAVING COUNT(*) > 10) x;
