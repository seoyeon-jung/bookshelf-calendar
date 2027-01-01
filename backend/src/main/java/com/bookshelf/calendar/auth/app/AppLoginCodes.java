package com.bookshelf.calendar.auth.app;

import com.github.benmanes.caffeine.cache.Cache;
import com.github.benmanes.caffeine.cache.Caffeine;
import com.github.benmanes.caffeine.cache.Ticker;
import java.time.Duration;
import java.util.Optional;

/**
 * 로그인 결과를 앱에 넘기는 일회용 코드 (#174). 주소에는 이 코드만 실리고 토큰은 실리지 않는다.
 * 1분 안에 한 번만 쓸 수 있고, 로그인을 시작한 앱만 가진 verifier가 있어야 한다.
 * 서버가 1대라 메모리에 둔다. 서버가 다시 켜지면 진행 중이던 로그인만 다시 하면 된다.
 */
class AppLoginCodes {

	static final Duration TTL = Duration.ofMinutes(1);

	private record Pending(Long memberId, String challenge) {
	}

	private final Cache<String, Pending> codes;

	AppLoginCodes(Ticker ticker) {
		this.codes = Caffeine.newBuilder().expireAfterWrite(TTL).maximumSize(10_000).ticker(ticker).build();
	}

	String issue(Long memberId, String challenge) {
		String code = AppSecrets.random();
		codes.put(code, new Pending(memberId, challenge));
		return code;
	}

	/** 꺼내면서 지운다(원자적). verifier가 틀려도 코드는 버려서 여러 번 맞혀 볼 수 없게 한다 */
	Optional<Long> consume(String code, String verifier) {
		return Optional.ofNullable(codes.asMap().remove(code))
			.filter(pending -> AppSecrets.sameText(pending.challenge(), AppSecrets.challengeOf(verifier)))
			.map(Pending::memberId);
	}

}
