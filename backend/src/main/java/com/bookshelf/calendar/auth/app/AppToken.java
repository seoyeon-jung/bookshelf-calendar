package com.bookshelf.calendar.auth.app;

import com.bookshelf.calendar.domain.common.BaseTimeEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.LocalDateTime;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

/** 앱 로그인 토큰 (#174). 원문은 앱에만 있고 여기에는 해시와 만료 시각만 둔다 */
@Getter
@Entity
@Table(name = "app_token")
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class AppToken extends BaseTimeEntity {

	@Id
	@GeneratedValue(strategy = GenerationType.IDENTITY)
	private Long id;

	@Column(name = "user_id", nullable = false)
	private Long userId;

	@Column(name = "token_hash", nullable = false, length = 64)
	private String tokenHash;

	@Column(name = "expires_at", nullable = false)
	private LocalDateTime expiresAt;

	static AppToken create(Long userId, String tokenHash, LocalDateTime expiresAt) {
		AppToken token = new AppToken();
		token.userId = userId;
		token.tokenHash = tokenHash;
		token.expiresAt = expiresAt;
		return token;
	}

}
