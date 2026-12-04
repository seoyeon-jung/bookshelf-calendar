-- #47 완독 시점 '달 모름': finished_precision에 YEAR 추가 (finished_at = 그 해 1월 1일)
-- ENUM 목록 끝에 값을 추가하면 기존 값의 내부 번호(DAY=1, MONTH=2)가 그대로라 기존 행은 바뀌지 않는다.
-- ALGORITHM = INSTANT: 메타데이터만 바꾸는 변경이어야 한다. 테이블을 다시 써야 하는 상황이면 조용히 복사하지 않고 실패한다.
ALTER TABLE reading_cycle
    MODIFY COLUMN finished_precision ENUM('DAY', 'MONTH', 'YEAR') NULL,
    ALGORITHM = INSTANT;
