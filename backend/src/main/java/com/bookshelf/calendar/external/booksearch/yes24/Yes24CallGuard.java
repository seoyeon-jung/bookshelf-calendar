package com.bookshelf.calendar.external.booksearch.yes24;

import com.bookshelf.calendar.external.booksearch.BookSearchRateLimitException;
import com.bookshelf.calendar.external.booksearch.BookSearchUnavailableException;
import com.bookshelf.calendar.external.booksearch.RateLimitScope;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.concurrent.atomic.AtomicReference;
import lombok.extern.slf4j.Slf4j;

/**
 * YES24 호출 보호기. 검색·상세 조회 모두 HTTP 요청 직전에 {@link #acquire()}를 거친다.
 * <ul>
 * <li>초당 제한: {@link SlidingWindowRateLimiter}</li>
 * <li>일일 한도(RATE_002)를 받으면 다음 자정(resetZone 기준, YES24는 매일 자정 초기화)까지 HTTP 없이 거부한다.
 * 캐시 적중은 클라이언트를 거치지 않으므로 그동안 캐시된 정보만 보인다</li>
 * <li>초당 한도(RATE_001)를 받으면 제한기에 1초 감속을 건다 (재시도는 하지 않음)</li>
 * </ul>
 * 상태는 메모리에만 있다 (서버 인스턴스 1대 전제, 재시작하면 첫 호출에서 다시 RATE_002를 받고 다시 차단된다).
 */
@Slf4j
final class Yes24CallGuard {

	static final Duration PER_SECOND_PENALTY = Duration.ofSeconds(1);

	private final SlidingWindowRateLimiter limiter;
	private final Clock clock;
	private final ZoneId resetZone;
	private final AtomicReference<Instant> dailyBlockedUntil = new AtomicReference<>(Instant.MIN);

	Yes24CallGuard(SlidingWindowRateLimiter limiter, Clock clock, ZoneId resetZone) {
		this.limiter = limiter;
		this.clock = clock;
		this.resetZone = resetZone;
	}

	static Yes24CallGuard system(Yes24LimitProperties properties) {
		return new Yes24CallGuard(
				SlidingWindowRateLimiter.system(properties.permitsPerSecond(), properties.maxWait()),
				Clock.systemUTC(), properties.dailyResetZone());
	}

	/**
	 * 호출 1건을 허가받는다. 필요하면 초당 제한 슬롯까지 기다린다.
	 * @throws BookSearchRateLimitException 일일 한도 차단 중(DAILY) 또는 초당 제한 대기가 너무 김(PER_SECOND)
	 */
	void acquire() {
		if (clock.instant().isBefore(dailyBlockedUntil.get())) {
			throw new BookSearchRateLimitException(RateLimitScope.DAILY);
		}
		boolean acquired;
		try {
			acquired = limiter.tryAcquire();
		}
		catch (InterruptedException e) {
			Thread.currentThread().interrupt();
			throw new BookSearchUnavailableException();
		}
		if (!acquired) {
			log.debug("YES24 초당 제한 대기 시간 초과로 호출하지 않음");
			throw new BookSearchRateLimitException(RateLimitScope.PER_SECOND);
		}
	}

	/**
	 * 외부 API가 호출 한도 초과를 알려 왔을 때 호출한다.
	 */
	void onRateLimited(RateLimitScope scope) {
		if (scope == RateLimitScope.DAILY) {
			Instant until = LocalDate.now(clock.withZone(resetZone)).plusDays(1).atStartOfDay(resetZone).toInstant();
			Instant previous = dailyBlockedUntil.getAndAccumulate(until, (a, b) -> a.isAfter(b) ? a : b);
			if (previous.isBefore(until)) {
				log.warn("YES24 일일 호출 한도 초과: {}까지 외부 호출을 멈추고 캐시만 사용", until);
			}
			return;
		}
		// PER_SECOND, UNKNOWN(429인데 어느 한도인지 모름)
		limiter.penalize(PER_SECOND_PENALTY);
		log.debug("YES24 초당 한도 초과 응답: {} 감속", PER_SECOND_PENALTY);
	}

}
