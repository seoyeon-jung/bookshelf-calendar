package com.bookshelf.calendar.external.booksearch.yes24;

import java.time.Duration;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.locks.ReentrantLock;
import java.util.function.LongSupplier;

/**
 * 슬라이딩 윈도우 호출 제한기: 어떤 1초 구간을 잡아도 호출이 permitsPerSecond건을 넘지 않게 한다.
 * <p>
 * 최근 permitsPerSecond건의 "예약 시각"을 링 버퍼에 두고, 새 호출은 (permitsPerSecond건 전 예약 + 1초) 이후로 예약한다.
 * 토큰 버킷(용량 10, 초당 10 보충)은 경계에서 1초 안에 최대 20건이 나갈 수 있어 쓰지 않았다.
 * <ul>
 * <li>예약 계산만 락 안에서 하고 잠드는 것은 락 밖에서 한다. Java 21 가상 스레드는 synchronized 안에서 잠들면
 * 캐리어 스레드를 붙잡으므로(pinning) ReentrantLock을 쓰고, 락을 짧게 잡는다</li>
 * <li>기다려야 하는 시간이 maxWait를 넘으면 예약하지 않고 바로 거부한다 (대기 줄이 끝없이 쌓이지 않게)</li>
 * <li>서버 인스턴스 1대 전제. 인스턴스가 늘면 Redis 같은 공유 저장소 기반 제한이 필요하다</li>
 * </ul>
 * 시간(nanoTime)과 잠들기(Sleeper)는 주입받아 테스트에서 가짜 시간으로 바꾼다.
 */
final class SlidingWindowRateLimiter {

	private static final long WINDOW_NANOS = TimeUnit.SECONDS.toNanos(1);

	/** 테스트에서 실제로 잠들지 않도록 바꿀 수 있는 잠들기 */
	@FunctionalInterface
	interface Sleeper {

		void sleepNanos(long nanos) throws InterruptedException;

	}

	private final long maxWaitNanos;
	private final LongSupplier nanoTime;
	private final Sleeper sleeper;
	private final ReentrantLock lock = new ReentrantLock();
	/** 최근 예약 시각. 예약 순서대로 들어가므로 next 위치가 가장 오래된 예약이다 */
	private final long[] slots;
	private int next;
	private int reserved;
	private boolean penalized;
	private long penaltyUntil;

	SlidingWindowRateLimiter(int permitsPerSecond, Duration maxWait, LongSupplier nanoTime, Sleeper sleeper) {
		if (permitsPerSecond < 1) {
			throw new IllegalArgumentException("permitsPerSecond는 1 이상이어야 합니다.");
		}
		this.slots = new long[permitsPerSecond];
		this.maxWaitNanos = maxWait.toNanos();
		this.nanoTime = nanoTime;
		this.sleeper = sleeper;
	}

	static SlidingWindowRateLimiter system(int permitsPerSecond, Duration maxWait) {
		return new SlidingWindowRateLimiter(permitsPerSecond, maxWait, System::nanoTime,
				nanos -> TimeUnit.NANOSECONDS.sleep(nanos));
	}

	/**
	 * 호출 1건을 예약하고 예약 시각까지 기다린다.
	 * @return 획득하면 true, 기다려야 하는 시간이 maxWait를 넘어 거부하면 false (잠들지 않음)
	 */
	boolean tryAcquire() throws InterruptedException {
		long waitNanos = reserveWaitNanos();
		if (waitNanos < 0) {
			return false;
		}
		if (waitNanos > 0) {
			sleeper.sleepNanos(waitNanos);
		}
		return true;
	}

	/**
	 * 호출 1건을 예약하고, 예약 시각까지 기다려야 하는 시간을 돌려준다.
	 * @return 기다릴 나노초 (0 이상). maxWait를 넘으면 예약하지 않고 -1
	 */
	long reserveWaitNanos() {
		lock.lock();
		try {
			long now = nanoTime.getAsLong();
			long slot = now;
			if (reserved == slots.length) {
				slot = Math.max(slot, slots[next] + WINDOW_NANOS);
			}
			if (penalized) {
				slot = Math.max(slot, penaltyUntil);
			}
			long waitNanos = slot - now;
			if (waitNanos > maxWaitNanos) {
				return -1;
			}
			slots[next] = slot;
			next = (next + 1) % slots.length;
			if (reserved < slots.length) {
				reserved++;
			}
			return waitNanos;
		}
		finally {
			lock.unlock();
		}
	}

	/**
	 * 외부 API가 초당 한도 초과(RATE_001)를 알려 왔을 때, 지금부터 duration 동안 새 예약을 뒤로 민다.
	 */
	void penalize(Duration duration) {
		lock.lock();
		try {
			long until = nanoTime.getAsLong() + duration.toNanos();
			penaltyUntil = penalized ? Math.max(penaltyUntil, until) : until;
			penalized = true;
		}
		finally {
			lock.unlock();
		}
	}

}
