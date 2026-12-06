package com.bookshelf.calendar.external.booksearch.yes24;

import static org.assertj.core.api.Assertions.assertThat;

import com.bookshelf.calendar.support.FakeTime;
import com.bookshelf.calendar.support.RateWindows;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import org.junit.jupiter.api.Test;

/**
 * 초당 호출 제한기. 실제로 잠들지 않는다: FakeTime으로 시간을 고정하거나 sleep만큼 앞으로 옮겨 결과를 결정적으로 만든다.
 */
class SlidingWindowRateLimiterTest {

	private static final Duration ONE_SECOND = Duration.ofSeconds(1);
	private static final long SECOND_NANOS = ONE_SECOND.toNanos();

	@Test
	void 동시에_30건을_예약하면_임의의_1초_구간에_10건_이하로_배치된다() throws Exception {
		// 시간을 0에 고정: 대기 시간 = 예약 슬롯 시각. 예약 계산은 락 안에서 하므로 스레드 순서와 무관하게 결과가 같다
		FakeTime time = new FakeTime(Instant.EPOCH);
		SlidingWindowRateLimiter limiter = new SlidingWindowRateLimiter(10, Duration.ofSeconds(3), time::nanoTime,
				nanos -> {
				});
		CountDownLatch start = new CountDownLatch(1);
		List<Future<Long>> futures = new ArrayList<>();
		try (ExecutorService executor = Executors.newFixedThreadPool(30)) {
			for (int i = 0; i < 30; i++) {
				futures.add(executor.submit(() -> {
					start.await();
					return limiter.reserveWaitNanos();
				}));
			}
			start.countDown();
			List<Long> slots = new ArrayList<>();
			for (Future<Long> future : futures) {
				slots.add(future.get());
			}
			Collections.sort(slots);

			assertThat(slots).doesNotContain(-1L);
			assertThat(RateWindows.maxCallsInAnyWindow(slots, ONE_SECOND)).isEqualTo(10);
			assertThat(slots.subList(0, 10)).containsOnly(0L);
			assertThat(slots.subList(10, 20)).containsOnly(SECOND_NANOS);
			assertThat(slots.subList(20, 30)).containsOnly(2 * SECOND_NANOS);
		}
	}

	@Test
	void 연속으로_30건을_획득하면_획득_시각이_1초_구간마다_10건_이하다() throws Exception {
		FakeTime time = new FakeTime(Instant.EPOCH);
		SlidingWindowRateLimiter limiter = new SlidingWindowRateLimiter(10, Duration.ofSeconds(3), time::nanoTime,
				time::sleepNanos);
		List<Long> acquiredAt = new ArrayList<>();

		for (int i = 0; i < 30; i++) {
			assertThat(limiter.tryAcquire()).isTrue();
			acquiredAt.add(time.nanoTime());
		}

		assertThat(RateWindows.maxCallsInAnyWindow(acquiredAt, ONE_SECOND)).isEqualTo(10);
		assertThat(time.nanoTime()).isEqualTo(2 * SECOND_NANOS);
	}

	@Test
	void 대기가_최대_대기_시간을_넘으면_예약하지_않고_거부한다() {
		FakeTime time = new FakeTime(Instant.EPOCH);
		SlidingWindowRateLimiter limiter = new SlidingWindowRateLimiter(10, Duration.ofSeconds(3), time::nanoTime,
				nanos -> {
				});

		// 0s, 1s, 2s, 3s 슬롯 40건까지는 대기 3초 이내
		for (int i = 0; i < 40; i++) {
			assertThat(limiter.reserveWaitNanos()).isNotNegative();
		}
		// 41번째는 4초를 기다려야 하므로 거부, 슬롯도 차지하지 않는다
		assertThat(limiter.reserveWaitNanos()).isEqualTo(-1L);
		assertThat(limiter.reserveWaitNanos()).isEqualTo(-1L);

		time.advance(ONE_SECOND);
		assertThat(limiter.reserveWaitNanos()).isEqualTo(3 * SECOND_NANOS);
	}

	@Test
	void 거부될_때는_잠들지_않는다() throws Exception {
		FakeTime time = new FakeTime(Instant.EPOCH);
		List<Long> sleeps = new ArrayList<>();
		SlidingWindowRateLimiter limiter = new SlidingWindowRateLimiter(1, Duration.ZERO, time::nanoTime,
				sleeps::add);

		assertThat(limiter.tryAcquire()).isTrue();
		assertThat(limiter.tryAcquire()).isFalse();
		assertThat(sleeps).isEmpty();
	}

	@Test
	void 시간이_지나면_바로_다시_획득한다() {
		FakeTime time = new FakeTime(Instant.EPOCH);
		SlidingWindowRateLimiter limiter = new SlidingWindowRateLimiter(10, Duration.ofSeconds(3), time::nanoTime,
				nanos -> {
				});
		for (int i = 0; i < 10; i++) {
			limiter.reserveWaitNanos();
		}

		time.advance(ONE_SECOND);

		assertThat(limiter.reserveWaitNanos()).isZero();
	}

	@Test
	void 감속을_걸면_다음_예약은_감속이_끝난_뒤로_밀린다() {
		FakeTime time = new FakeTime(Instant.EPOCH);
		SlidingWindowRateLimiter limiter = new SlidingWindowRateLimiter(10, Duration.ofSeconds(3), time::nanoTime,
				nanos -> {
				});

		limiter.penalize(ONE_SECOND);

		assertThat(limiter.reserveWaitNanos()).isEqualTo(SECOND_NANOS);
		time.advance(Duration.ofSeconds(2));
		assertThat(limiter.reserveWaitNanos()).isZero();
	}

}
