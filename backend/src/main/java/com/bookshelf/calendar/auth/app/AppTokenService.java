package com.bookshelf.calendar.auth.app;

import com.bookshelf.calendar.common.error.BusinessException;
import com.bookshelf.calendar.common.error.ErrorCode;
import com.bookshelf.calendar.domain.member.MemberRepository;
import java.time.Clock;
import java.time.Duration;
import java.time.LocalDateTime;
import java.util.Optional;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 앱 로그인 토큰 발급·확인·삭제 (#174). 마지막으로 쓴 날부터 90일 동안 유효하다.
 * 토큰이 256비트 무작위 값이라 비밀번호와 달리 느린 해시나 salt 없이 SHA-256이면 충분하다.
 */
@Service
@RequiredArgsConstructor
public class AppTokenService {

	static final Duration TTL = Duration.ofDays(90);
	/** 요청마다 UPDATE하지 않도록 만료 연장은 하루에 한 번만 한다 */
	private static final Duration EXTEND_EVERY = Duration.ofDays(1);

	private final AppTokenRepository appTokenRepository;
	private final MemberRepository memberRepository;
	private final Clock clock;

	/** @return 토큰 원문. 여기서 한 번만 돌려주고 어디에도 남기지 않는다 */
	@Transactional
	public String issue(Long memberId) {
		// 탈퇴와 같은 순서(users → 나머지)로 잠근다. 그 사이 탈퇴했으면 발급하지 않는다
		memberRepository.findByIdForUpdate(memberId)
			.orElseThrow(() -> new BusinessException(ErrorCode.UNAUTHORIZED));
		LocalDateTime now = LocalDateTime.now(clock);
		appTokenRepository.bulkDeleteExpired(memberId, now);
		String token = AppSecrets.random();
		appTokenRepository.save(AppToken.create(memberId, AppSecrets.sha256Hex(token), now.plus(TTL)));
		return token;
	}

	/** @return 토큰 주인의 memberId. 없거나 만료됐으면 비어 있다 */
	@Transactional
	public Optional<Long> authenticate(String token) {
		LocalDateTime now = LocalDateTime.now(clock);
		return appTokenRepository.findByTokenHash(AppSecrets.sha256Hex(token))
			.filter(found -> found.getExpiresAt().isAfter(now))
			.map(found -> {
				if (found.getExpiresAt().isBefore(now.plus(TTL).minus(EXTEND_EVERY))) {
					appTokenRepository.extend(found.getId(), now.plus(TTL));
				}
				return found.getUserId();
			});
	}

	@Transactional
	public void revoke(String token) {
		appTokenRepository.bulkDeleteByTokenHash(AppSecrets.sha256Hex(token));
	}

}
