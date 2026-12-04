# reading_log 인덱스 측정 (이슈 #48)

월별 캘린더 쿼리(`ReadingLogRepository.findCalendarRows`)가 reading_log 인덱스 구성(A~D)에 따라 어떻게 실행되는지 측정하는 재현 스크립트입니다. 결과와 결론은 [docs/perf/reading-log-index.md](../../../docs/perf/reading-log-index.md)에 있습니다.

- 개발 DB(`bookshelf-mysql`)는 쓰지 않습니다. 측정 전용 컨테이너 `bookshelf-perf-mysql`(mysql:8.4, 포트 3307, 볼륨 없음)을 따로 띄웁니다
- 운영 코드·스키마는 바꾸지 않습니다. 스키마는 `V1__init.sql`을 그대로 넣습니다
- 더미 데이터는 식별자만 있습니다 (YES24 도서 정보 없음)
- root 비밀번호는 `up` 할 때마다 새로 만들어 컨테이너 환경변수로만 넘깁니다. 파일에 남지 않습니다

## 실행 (Git Bash, 이 폴더에서)

```bash
./perf-db.sh up        # 컨테이너 시작 (buffer pool 128M 고정)
./perf-db.sh schema    # V1__init.sql
./perf-db.sh seed      # 더미 데이터 약 300만 행 (수 분)

./measure.sh C         # 인덱스를 바꾸고 EXPLAIN / EXPLAIN ANALYZE / Handler_read / warm 10회 중앙값·p90
./measure.sh B
./measure.sh A
./measure.sh D
./measure.sh C cold    # (참고) 현재 인덱스 그대로, 사용자마다 재시작 직후 1회. warm 측정 바로 뒤에 같은 안으로 실행

./perf-db.sh down      # 컨테이너와 익명 볼륨 삭제 (이미지는 남김)
```

결과 원본은 `out/`(gitignore)에 저장됩니다: `out/<안>-<유형>.txt`, `out/summary.tsv`.

## 파일

| 파일 | 내용 |
| --- | --- |
| `perf-db.sh` | 컨테이너 up/schema/seed/restart/sql/down |
| `seed.sql` | 더미 데이터 (사용자 1만 명, 헤비 10%·보통 30%·라이트 60%) |
| `variants.sql` | 안 A~D에서 추가할 인덱스 |
| `measure.sh` | 측정. 실행 전에 reading_log 보조 인덱스를 uk(cycle_id, read_date)만 남기고 지운 뒤 안의 인덱스를 추가한다 |

## 운영 스키마와 다른 점

- `fk_reading_log_users`를 perf 스키마에서만 지웠습니다. 이 FK는 user_id로 시작하는 인덱스를 요구해서, 안 A·D에서 `(user_id, read_date)` 인덱스를 지울 수 없기 때문입니다 (ERROR 1553). FK는 SELECT 실행 계획에 영향을 주지 않습니다
