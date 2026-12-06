-- 독서잉 초기 스키마 (기준: docs/erd.dbml)
-- YES24 상품 정보(제목, 저자, 가격, 별점, 소개, 이미지 등)는 저장하지 않는다. book에는 식별자와 CUSTOM 전용 컬럼만 둔다.
-- FK는 ON DELETE 미지정(RESTRICT). 삭제는 reading_log -> reading_cycle -> user_book 순서의 벌크 삭제로 처리한다.
-- 이름 규칙: uk_<테이블>_<컬럼들>, idx_<테이블>_<컬럼들>, fk_<테이블>_<참조테이블>[_<구분>]

CREATE TABLE users (
    id               BIGINT       NOT NULL AUTO_INCREMENT,
    nickname         VARCHAR(50)  NOT NULL,
    oauth_provider   VARCHAR(20)  NOT NULL,
    oauth_id         VARCHAR(100) NOT NULL,
    shelf_visibility ENUM('PRIVATE', 'LINK', 'PUBLIC') NOT NULL DEFAULT 'PRIVATE',
    created_at       DATETIME     NOT NULL,
    PRIMARY KEY (id),
    CONSTRAINT uk_users_oauth_provider_oauth_id UNIQUE (oauth_provider, oauth_id)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_ai_ci;

CREATE TABLE book (
    id                BIGINT       NOT NULL AUTO_INCREMENT,
    source            ENUM('YES24', 'CUSTOM') NOT NULL,
    isbn13            CHAR(13)     NULL,
    yes24_item_id     BIGINT       NULL,
    owner_user_id     BIGINT       NULL,
    custom_title      VARCHAR(255) NULL,
    custom_author     VARCHAR(255) NULL,
    custom_page_count INT          NULL,
    custom_spine_color CHAR(7)     NULL,
    created_at        DATETIME     NOT NULL,
    PRIMARY KEY (id),
    CONSTRAINT uk_book_isbn13 UNIQUE (isbn13),
    CONSTRAINT uk_book_yes24_item_id UNIQUE (yes24_item_id),
    CONSTRAINT fk_book_users_owner FOREIGN KEY (owner_user_id) REFERENCES users (id)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_ai_ci;

CREATE TABLE user_book (
    id         BIGINT   NOT NULL AUTO_INCREMENT,
    user_id    BIGINT   NOT NULL,
    book_id    BIGINT   NOT NULL,
    status     ENUM('READING', 'PAUSED', 'DONE', 'WISH') NOT NULL,
    created_at DATETIME NOT NULL,
    PRIMARY KEY (id),
    CONSTRAINT uk_user_book_user_id_book_id UNIQUE (user_id, book_id),
    INDEX idx_user_book_user_id_status (user_id, status),
    CONSTRAINT fk_user_book_users FOREIGN KEY (user_id) REFERENCES users (id),
    CONSTRAINT fk_user_book_book FOREIGN KEY (book_id) REFERENCES book (id)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_ai_ci;

CREATE TABLE reading_cycle (
    id                 BIGINT  NOT NULL AUTO_INCREMENT,
    user_book_id       BIGINT  NOT NULL,
    user_id            BIGINT  NOT NULL,
    cycle_no           INT     NOT NULL,
    started_at         DATE    NULL,
    finished_at        DATE    NULL,
    finished_precision ENUM('DAY', 'MONTH') NULL,
    current_page       INT     NULL,
    rating             TINYINT NULL,
    PRIMARY KEY (id),
    CONSTRAINT uk_reading_cycle_user_book_id_cycle_no UNIQUE (user_book_id, cycle_no),
    INDEX idx_reading_cycle_user_id_finished_at (user_id, finished_at),
    CONSTRAINT fk_reading_cycle_user_book FOREIGN KEY (user_book_id) REFERENCES user_book (id),
    CONSTRAINT fk_reading_cycle_users FOREIGN KEY (user_id) REFERENCES users (id)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_ai_ci;

CREATE TABLE reading_log (
    id         BIGINT NOT NULL AUTO_INCREMENT,
    user_id    BIGINT NOT NULL,
    cycle_id   BIGINT NOT NULL,
    read_date  DATE   NOT NULL,
    start_page INT    NULL,
    end_page   INT    NULL,
    memo       TEXT   NULL,
    PRIMARY KEY (id),
    CONSTRAINT uk_reading_log_cycle_id_read_date UNIQUE (cycle_id, read_date),
    INDEX idx_reading_log_user_id_read_date (user_id, read_date),
    CONSTRAINT fk_reading_log_users FOREIGN KEY (user_id) REFERENCES users (id),
    CONSTRAINT fk_reading_log_reading_cycle FOREIGN KEY (cycle_id) REFERENCES reading_cycle (id)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_ai_ci;
