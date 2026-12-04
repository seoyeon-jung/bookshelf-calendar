# reading_log 인덱스 EXPLAIN 비교 (이슈 #48)

월별 캘린더 쿼리가 `idx_reading_log_user_id_read_date (user_id, read_date)`를 실제로 쓰는지, 다른 인덱스 구성과 비교하면 어떤지 측정했습니다.
재현 스크립트는 [backend/perf/reading-log-index](../../backend/perf/reading-log-index/README.md)에 있습니다.

## 결론 (요약)

- **현재 인덱스 C `(user_id, read_date)`를 유지합니다. 인덱스를 바꾸는 마이그레이션은 필요 없습니다.**
- C에서는 캘린더 쿼리가 `reading_log`를 사용자·월 범위만큼만 읽습니다 (`type=range`, EXPLAIN rows = 실제 반환 행). warm 중앙값은 헤비 사용자 0.94ms로 네 안 중 가장 빠릅니다.
- 예상과 달리 **인덱스가 없어도(A) 캘린더 쿼리는 전체 스캔이 되지 않았습니다.**
  - 쿼리의 `ub.user_id = ?` 조건 때문에 옵티마이저가 user_book → reading_cycle → reading_log 경로를 탑니다. 이 경로는 user_book의 `uk(user_id, book_id)`와 reading_log의 `uk(cycle_id, read_date)`를 씁니다.
  - 그 결과 A는 헤비 1.51ms, C는 0.94ms였습니다.
- 다만 이 경로는 **사용자 서재의 전체 책(회독) 수에 비례**합니다. 헤비 사용자는 60권이라 60번 인덱스를 탐색하고, 그 달에 읽지 않은 책도 모두 확인합니다. C는 그 달 기록 수에만 비례합니다.
- 조인 경로가 없는 `reading_log` 단독 조회(보조 측정)에서는 차이가 분명합니다.
  - A는 전체 스캔으로 317만 행을 읽어 약 1.4~1.6초가 걸렸습니다. C는 0.2~0.4ms였습니다.
  - D `(read_date, user_id)`는 날짜 범위 안의 모든 사용자 기록(약 17.5만 개 인덱스 항목)을 훑어 20~60ms였습니다.
  - B `(user_id)`는 그 사용자의 전체 기록을 읽어 헤비 사용자 기준 7ms였습니다.
- C는 `fk_reading_log_users`가 요구하는 user_id 선두 인덱스 역할도 합니다. D로 바꾸면 FK 때문에 user_id 인덱스를 따로 둬야 합니다.

## 측정 조건

| 항목 | 값 |
| --- | --- |
| DB | MySQL 8.4.13 (Docker `mysql:8.4`), 개발 DB와 분리한 측정 전용 컨테이너 |
| 호스트 | Windows 11 + Docker Desktop, 8 CPU, Docker 메모리 약 7.6GB |
| buffer pool | 128MB (명시). reading_log 데이터 179MB + 보조 인덱스가 buffer pool보다 큼 |
| 스키마 | `V1__init.sql` 그대로. 단 `fk_reading_log_users`만 측정 스키마에서 삭제 (아래 참고) |
| 측정 쿼리 | `ReadingLogRepository.findCalendarRows`가 Hibernate로 만드는 SQL 그대로 (테스트 실행 로그에서 확인) |
| 측정 기간 | 2026-07 → 조회 범위 2026-06-30 ~ 2026-08-01 (`CalendarQueryService.findMonth`가 전월 마지막 날 ~ 다음 달 첫날을 읽음) |
| 통계 | 안마다 인덱스 변경 후 `ANALYZE TABLE` |
| warm | 워밍업 2회 버리고 10회 실행, `performance_schema.events_statements_history_long.TIMER_WAIT` 기준 중앙값·p90 (nearest-rank, 10개 중 9번째) |
| cold | (참고) 컨테이너 재시작 직후 1회. buffer pool 덤프/로드 끔 |

### 측정 쿼리

```sql
select rl1_0.read_date,rl1_0.start_page,rl1_0.end_page,c1_0.cycle_no,ub1_0.id,b1_0.id,b1_0.source,b1_0.yes24_item_id,b1_0.custom_title,b1_0.custom_page_count
from reading_log rl1_0
join reading_cycle c1_0 on c1_0.id=rl1_0.cycle_id
join user_book ub1_0 on ub1_0.id=c1_0.user_book_id
join book b1_0 on b1_0.id=ub1_0.book_id
where rl1_0.user_id=? and ub1_0.user_id=? and rl1_0.read_date between ? and ?
order by rl1_0.read_date,ub1_0.id,c1_0.cycle_no
```

### 더미 데이터 (도서 정보 없이 식별자만)

| 테이블 | 행 수 |
| --- | --- |
| users | 10,000 |
| book | 50,500 (YES24 식별자 50,000 + CUSTOM 500) |
| user_book | 150,000 |
| reading_cycle | 161,000 |
| reading_log | 3,170,000 (PRIMARY 179MB, 보조 인덱스 하나당 약 86MB) |

| 사용자 유형 | 비율 | 서재 | 1인 기록 | 측정 사용자 | 측정 달 기록 |
| --- | --- | --- | --- | --- | --- |
| 헤비 | 10% | 60권 | 약 1,550 | user 5000 | 78 |
| 보통 | 30% | 20권 | 약 420 | user 5001 | 21 |
| 라이트 | 60% | 5권 | 약 60 | user 5004 | 10 |

- 기간 2025-01-01 ~ 2026-11-30 (미래 날짜 없음). RAND() 없이 id 기반 공식으로 만들어서 다시 실행해도 같은 데이터가 나옵니다
- reading_log는 **날짜 → 사용자 순**으로 넣었습니다. 운영처럼 여러 사용자의 기록이 시간순으로 섞여, 한 사용자의 기록이 PK 상에 흩어지게 하려는 것입니다

### 비교한 인덱스 (reading_log)

모든 안에서 운영과 같은 `uk_reading_log_cycle_id_read_date (cycle_id, read_date)`는 유지했습니다.

| 안 | 보조 인덱스 |
| --- | --- |
| A | 없음 (기준선) |
| B | `(user_id)` |
| C | `(user_id, read_date)` — 현재 운영 |
| D | `(read_date, user_id)` |

## 결과 1: 캘린더 실제 쿼리

| 안 | 유형 | 실행 계획 (reading_log 접근) | type / key | EXPLAIN rows | 실제 반환 | rows_examined | warm 중앙값 | warm p90 | cold (참고) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| A | 헤비 | user_book → cycle → log | ref / uk_reading_log_cycle_id_read_date | 18 (회독당) × 60 | 78 | 338 | 1.513ms | 2.092ms | 61.3ms |
| A | 보통 | user_book → cycle → log | ref / uk_reading_log_cycle_id_read_date | 18 × 20 | 21 | 103 | 0.575ms | 0.703ms | 30.5ms |
| A | 라이트 | user_book → cycle → log | ref / uk_reading_log_cycle_id_read_date | 18 × 5 | 10 | 36 | 0.365ms | 0.457ms | 34.4ms |
| B | 헤비 | user_book → cycle → log | ref / uk_reading_log_cycle_id_read_date | 20 × 60 | 78 | 338 | 1.767ms | 2.200ms | 49.5ms |
| B | 보통 | user_book → cycle → log | ref / uk_reading_log_cycle_id_read_date | 20 × 20 | 21 | 103 | 1.064ms | 1.545ms | 40.3ms |
| B | 라이트 | log 먼저 | ref / idx_perf_user_id | 60 | 10 | 100 | 0.380ms | 0.470ms | 28.2ms |
| **C** | 헤비 | **log 먼저** | **range / idx_reading_log_user_id_read_date** | **78** | 78 | 390 | **0.939ms** | **1.020ms** | 37.5ms |
| **C** | 보통 | **log 먼저** | **range / idx_reading_log_user_id_read_date** | **21** | 21 | 105 | **0.327ms** | **0.402ms** | 33.7ms |
| **C** | 라이트 | **log 먼저** | **range / idx_reading_log_user_id_read_date** | **10** | 10 | 50 | **0.357ms** | **0.447ms** | 23.1ms |
| D | 헤비 | user_book → cycle → log | ref / uk_reading_log_cycle_id_read_date | 19 × 60 | 78 | 338 | 1.330ms | 1.384ms | 48.1ms |
| D | 보통 | user_book → cycle → log | ref / uk_reading_log_cycle_id_read_date | 19 × 20 | 21 | 103 | 0.603ms | 0.702ms | 69.0ms |
| D | 라이트 | user_book → cycle → log | ref / uk_reading_log_cycle_id_read_date | 19 × 5 | 10 | 36 | 0.368ms | 0.497ms | 20.2ms |

- rows_examined: performance_schema 값. 조인한 모든 테이블에서 읽은 행 수의 합입니다
- 모든 안에서 Extra에 `Using temporary; Using filesort`가 있습니다. `order by`가 여러 테이블 컬럼(read_date, ub.id, cycle_no)이라 인덱스 순서로 정렬을 대신할 수 없기 때문입니다. 정렬 대상은 그 달 기록 수(최대 수십~수백 행)라 비용은 작습니다
- D는 캘린더 쿼리에서 새 인덱스를 아예 쓰지 않았습니다. 옵티마이저가 user_book 경유 경로를 더 싸다고 봤습니다

### C (현재) EXPLAIN ANALYZE — 헤비 사용자 (cost 등 일부 생략, 원본은 out/C-heavy.txt)

```
-> Sort: rl1_0.read_date, ub1_0.id, c1_0.cycle_no  (actual time=0.659..0.665 rows=78 loops=1)
    -> Nested loop inner join (actual time=0.232..0.593 rows=78 loops=1)
        -> Nested loop inner join (actual time=0.226..0.475 rows=78 loops=1)
            -> Nested loop inner join (actual time=0.219..0.352 rows=78 loops=1)
                -> Index range scan on rl1_0 using idx_reading_log_user_id_read_date
                   over (user_id = 5000 AND '2026-06-30' <= read_date <= '2026-08-01')  (rows=78) (actual rows=78 loops=1)
                -> Single-row index lookup on c1_0 using PRIMARY (id=rl1_0.cycle_id)  (loops=78)
            -> Filter: (ub1_0.user_id = 5000)
                -> Single-row index lookup on ub1_0 using PRIMARY (id=c1_0.user_book_id)  (loops=78)
        -> Single-row index lookup on b1_0 using PRIMARY (id=ub1_0.book_id)  (loops=78)
```

### A (인덱스 없음) EXPLAIN ANALYZE — 헤비 사용자 (일부 생략, 원본은 out/A-heavy.txt)

```
-> Sort: rl1_0.read_date, ub1_0.id, c1_0.cycle_no  (actual time=24.7..24.8 rows=78 loops=1)
    -> Nested loop inner join (actual time=9.55..24.6 rows=78 loops=1)
        -> Nested loop inner join (actual rows=62 loops=1)
            -> Nested loop inner join (actual rows=60 loops=1)
                -> Covering index lookup on ub1_0 using uk_user_book_user_id_book_id (user_id=5000)  (actual rows=60 loops=1)
                -> Single-row index lookup on b1_0 using PRIMARY (id=ub1_0.book_id)  (loops=60)
            -> Covering index lookup on c1_0 using uk_reading_cycle_user_book_id_cycle_no (user_book_id=ub1_0.id)  (loops=60)
        -> Filter: (rl1_0.user_id = 5000)
            -> Index lookup on rl1_0 using uk_reading_log_cycle_id_read_date (cycle_id=c1_0.id),
               with index condition: (read_date between '2026-06-30' and '2026-08-01')  (actual rows=1.26 loops=62)
```

- 서재의 60권 × 회독마다 reading_log 인덱스를 탐색합니다 (`loops=62`). 그 달에 읽지 않은 책도 모두 확인합니다
- 이 EXPLAIN ANALYZE는 인덱스를 바꾼 직후 첫 실행이라 24.7ms입니다. warm 10회 중앙값은 1.5ms입니다

## 결과 2 (보조): reading_log 단독 조회

user_book 경유 경로가 없을 때 인덱스 자체의 효과를 보려고, 캘린더 쿼리에서 조인을 뺀 쿼리도 측정했습니다.
같은 사용자·기간 조건이고, 연간 통계나 삭제처럼 reading_log만 읽는 쿼리가 이 형태입니다.

```sql
select read_date, cycle_id, start_page, end_page from reading_log
where user_id = ? and read_date between ? and ? order by read_date
```

| 안 | type / key | 실제로 읽은 것 (헤비) | warm 중앙값 헤비 / 보통 / 라이트 | p90 헤비 |
| --- | --- | --- | --- | --- |
| A | ALL / 없음 | **테이블 전체 3,170,000행** (Handler_read_rnd_next) | **1,421 / 1,554 / 1,499ms** | 1,509ms |
| B | ref / idx_perf_user_id | 그 사용자 전체 기록 1,550행 | 7.15 / 1.34 / 0.24ms | 8.45ms |
| **C** | **range / idx_reading_log_user_id_read_date** | **78행 (반환 행과 같음)** | **0.43 / 0.20 / 0.22ms** | **0.52ms** |
| D | range / idx_perf_read_date_user_id | 그 기간 모든 사용자 인덱스 항목 약 174,630개 (ICP로 거른 뒤 78행) | 19.1 / 59.4 / 20.5ms | 28.4ms |

- D는 다시 측정하면 26.1 / 39.4 / 22.1ms였습니다. 유형별 순서는 바뀌지만 20~60ms 범위는 같습니다. D가 읽는 범위는 사용자와 관계없이 같은 날짜 구간이라, 유형별 차이는 측정 잡음으로 봅니다
- [추측] 사용자 수가 늘면 A는 테이블 크기에, D는 하루 전체 기록 수에 비례해서 느려집니다. C는 그 사용자의 그 달 기록 수에만 비례합니다

## cold 측정에 대해

- 재시작 직후 1회 값은 20~69ms로, 안 사이의 순서가 일정하지 않았습니다 (C 23~37ms, A 31~61ms, B 28~49ms, D 20~69ms)
- 재시작 직후 첫 쿼리에는 테이블 열기, 데이터 딕셔너리·통계 로드, 각 인덱스 루트 페이지 읽기가 함께 들어갑니다. 그래서 인덱스 구성 차이보다 이 고정 비용이 큽니다. 결론에는 쓰지 않고 참고로만 남깁니다

## 운영 스키마와 다른 점

- **`fk_reading_log_users`를 측정 스키마에서만 삭제했습니다.** 이 FK는 user_id로 시작하는 인덱스를 요구해서, A·D처럼 `(user_id, read_date)`를 지우면 `ERROR 1553 (Cannot drop index needed in a foreign key constraint)`가 납니다. FK는 SELECT 실행 계획에 영향을 주지 않습니다
- 더미 데이터 적재 동안만 reading_log 보조 인덱스를 빼고, 적재 후 다시 만들었습니다 (측정 시점의 인덱스는 위 표와 같음)

## 한계

- 사용자 1만 명, 317만 행 규모입니다. 기획서 7.1의 10만 명 × 연 500건(약 5천만 행)은 측정하지 않았습니다
- [추측] 서재가 수백 권인 사용자는 A·B·D의 user_book 경유 경로가 책 수에 비례해서 느려질 것입니다. 이번 데이터의 헤비 사용자는 60권입니다
- 로컬 Docker Desktop(Windows) 한 대에서 잰 값입니다. 절대 시간보다 안 사이의 상대 비교로 봐야 합니다
- 쓰기 비용(INSERT 시 인덱스 갱신)과 연간 책장 `(user_id, finished_at)` 인덱스는 이번에 측정하지 않았습니다
