-- #174 앱 로그인 토큰. 원문은 저장하지 않고 SHA-256 해시(16진수 64자)만 둔다.
-- 한 회원이 기기마다 하나씩 가질 수 있다. 로그아웃하면 그 행만, 탈퇴하면 그 회원의 행을 모두 지운다 (users보다 먼저).
CREATE TABLE app_token (
    id         BIGINT      NOT NULL AUTO_INCREMENT,
    user_id    BIGINT      NOT NULL,
    token_hash VARCHAR(64) NOT NULL,
    expires_at DATETIME    NOT NULL,
    created_at DATETIME    NOT NULL,
    PRIMARY KEY (id),
    CONSTRAINT uk_app_token_token_hash UNIQUE (token_hash),
    CONSTRAINT fk_app_token_users FOREIGN KEY (user_id) REFERENCES users (id)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_ai_ci;
