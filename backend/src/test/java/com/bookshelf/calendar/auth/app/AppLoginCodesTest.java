package com.bookshelf.calendar.auth.app;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Duration;
import java.util.concurrent.atomic.AtomicLong;
import org.junit.jupiter.api.Test;

/** 일회용 코드: 1분, 한 번, verifier가 맞을 때만 (#174) */
class AppLoginCodesTest {

	private static final String VERIFIER = "verifier-of-the-app";

	private final AtomicLong nanos = new AtomicLong();
	private final AppLoginCodes codes = new AppLoginCodes(nanos::get);

	@Test
	void RFC_7636_예시와_같은_challenge를_만든다() {
		assertThat(AppSecrets.challengeOf("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk"))
			.isEqualTo("E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM");
	}

	@Test
	void 맞는_verifier로_한_번만_쓸_수_있다() {
		String code = issue();

		assertThat(codes.consume(code, VERIFIER)).contains(7L);
		assertThat(codes.consume(code, VERIFIER)).isEmpty();
	}

	@Test
	void verifier가_틀리면_거부하고_코드도_버린다() {
		String code = issue();

		assertThat(codes.consume(code, "wrong")).isEmpty();
		assertThat(codes.consume(code, VERIFIER)).isEmpty();
	}

	@Test
	void 일_분이_지나면_쓸_수_없다() {
		String inTime = issue();
		nanos.addAndGet(Duration.ofSeconds(59).toNanos());
		assertThat(codes.consume(inTime, VERIFIER)).contains(7L);

		String late = issue();
		nanos.addAndGet(Duration.ofSeconds(60).toNanos());
		assertThat(codes.consume(late, VERIFIER)).isEmpty();
	}

	private String issue() {
		return codes.issue(7L, AppSecrets.challengeOf(VERIFIER));
	}

}
