-- #146 서재 디자인과 프로필 캐릭터 고르기
-- shelf_theme: 고르지 않은 회원과 기존 회원은 모두 책가도(가).
-- avatar: NULL이면 "달마다 그 달의 띠 동물". 캐릭터를 늘릴 때는 ENUM 목록 끝에 추가한다 (V2와 같은 이유).
-- ALGORITHM = INSTANT: 칸 추가는 메타데이터만 바꾼다. 테이블을 다시 써야 하는 상황이면 조용히 복사하지 않고 실패한다.
ALTER TABLE users
    ADD COLUMN shelf_theme ENUM('CHAEKGADO', 'OAK', 'CHAEKGEORI', 'SILK') NOT NULL DEFAULT 'CHAEKGADO',
    ADD COLUMN avatar ENUM('RAT', 'OX', 'TIGER', 'RABBIT', 'DRAGON', 'SNAKE', 'HORSE', 'SHEEP', 'MONKEY', 'ROOSTER', 'DOG', 'PIG',
                           'MAGPIE', 'HAETAE', 'DOKKAEBI', 'TURTLE') NULL,
    ALGORITHM = INSTANT;
