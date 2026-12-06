package com.bookshelf.calendar.external.booksearch.yes24;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.bookshelf.calendar.external.booksearch.BookSearchRateLimitException;
import com.bookshelf.calendar.external.booksearch.RateLimitScope;
import com.bookshelf.calendar.support.FakeTime;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import org.junit.jupiter.api.Test;

/**
 * YES24 호출 보호기: 초당 제한 + 일일 한도 차단. FakeTime으로 시간을 옮겨 결정적으로 검증한다.
 */
class Yes24CallGuardTest {

	private static final ZoneId KST = ZoneId.of("Asia/Seoul");
	/** 2026-12-01 14:00 KST */
	private static final Instant AFTERNOON_KST = Instant.parse("2026-12-01T05:00:00Z");
	/** 2026-12-02 00:00 KST */
	private static final Instant NEXT_MIDNIGHT_KST = Instant.parse("2026-12-01T15:00:00Z");

	private static Yes24CallGuard guard(FakeTime time, int permitsPerSecond, Duration maxWait) {
		SlidingWindowRateLimiter limiter = new SlidingWindowRateLimiter(permitsPerSecond, maxWait, time::nanoTime,
				time::sleepNanos);
		return new Yes24CallGuard(limiter, time.clock(), KST);
	}

	@Test
	void 일일_한도_초과_후에는_다음_KST_자정까지_호출하지_않는다() {
		FakeTime time = new FakeTime(AFTERNOON_KST);
		Yes24CallGuard guard = guard(time, 10, Duration.ofSeconds(3));

		guard.onRateLimited(RateLimitScope.DAILY);

		assertThatThrownBy(guard::acquire).isInstanceOfSatisfying(BookSearchRateLimitException.class,
				e -> assertThat(e.getScope()).isEqualTo(RateLimitScope.DAILY));

		time.advance(Duration.between(AFTERNOON_KST, NEXT_MIDNIGHT_KST).minusSeconds(1));
		assertThatThrownBy(guard::acquire).isInstanceOf(BookSearchRateLimitException.class);

		time.advance(Duration.ofSeconds(1));
		assertThatCode(guard::acquire).doesNotThrowAnyException();
	}

	@Test
	void 차단_중에는_초당_제한_슬롯을_쓰지_않는다() {
		FakeTime time = new FakeTime(AFTERNOON_KST);
		Yes24CallGuard guard = guard(time, 1, Duration.ZERO);
		guard.onRateLimited(RateLimitScope.DAILY);

		for (int i = 0; i < 5; i++) {
			assertThatThrownBy(guard::acquire).isInstanceOf(BookSearchRateLimitException.class);
		}
		time.advance(Duration.between(AFTERNOON_KST, NEXT_MIDNIGHT_KST));

		// 슬롯 1개가 그대로 남아 있어야 한다
		assertThatCode(guard::acquire).doesNotThrowAnyException();
	}

	@Test
	void 초당_한도_초과_응답을_받으면_1초_감속한다() {
		FakeTime time = new FakeTime(AFTERNOON_KST);
		Yes24CallGuard guard = guard(time, 10, Duration.ofSeconds(3));

		guard.onRateLimited(RateLimitScope.PER_SECOND);
		guard.acquire();

		// 감속 1초만큼 (가짜로) 잠든 뒤 획득
		assertThat(time.nanoTime()).isEqualTo(Duration.ofSeconds(1).toNanos());
	}

	@Test
	void 초당_제한_대기가_최대_대기_시간을_넘으면_PER_SECOND_한도_예외다() {
		FakeTime time = new FakeTime(AFTERNOON_KST);
		Yes24CallGuard guard = guard(time, 1, Duration.ZERO);
		guard.acquire();

		assertThatThrownBy(guard::acquire).isInstanceOfSatisfying(BookSearchRateLimitException.class,
				e -> assertThat(e.getScope()).isEqualTo(RateLimitScope.PER_SECOND));
	}

}
