package com.bookshelf.calendar.support;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.concurrent.atomic.AtomicLong;

/**
 * 테스트용 가짜 시간. 실제로 기다리지 않고 시간을 앞으로 옮겨 시간 의존 코드를 결정적으로 검증한다.
 * <ul>
 * <li>{@link #nanoTime()}: 단조 시간 (제한기, Caffeine Ticker용)</li>
 * <li>{@link #clock()}: 벽시계 (일일 한도 자정 계산용). 단조 시간과 같이 움직인다</li>
 * <li>{@link #sleepNanos(long)}: 잠드는 대신 그만큼 시간을 앞으로 옮긴다</li>
 * </ul>
 */
public final class FakeTime {

	private final Instant start;
	private final AtomicLong elapsedNanos = new AtomicLong();

	public FakeTime(Instant start) {
		this.start = start;
	}

	public long nanoTime() {
		return elapsedNanos.get();
	}

	public void sleepNanos(long nanos) {
		if (nanos > 0) {
			elapsedNanos.addAndGet(nanos);
		}
	}

	public void advance(Duration duration) {
		elapsedNanos.addAndGet(duration.toNanos());
	}

	public Instant now() {
		return start.plusNanos(elapsedNanos.get());
	}

	public Clock clock() {
		return new FakeClock(ZoneOffset.UTC);
	}

	private final class FakeClock extends Clock {

		private final ZoneId zone;

		private FakeClock(ZoneId zone) {
			this.zone = zone;
		}

		@Override
		public ZoneId getZone() {
			return zone;
		}

		@Override
		public Clock withZone(ZoneId zone) {
			return new FakeClock(zone);
		}

		@Override
		public Instant instant() {
			return now();
		}

	}

}
