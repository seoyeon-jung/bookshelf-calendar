package com.bookshelf.calendar.support;

import java.time.Duration;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

/**
 * 호출 시각 목록에서 "임의의 1초 구간 [t, t+1s)"에 들어가는 최대 호출 수를 센다.
 */
public final class RateWindows {

	private RateWindows() {
	}

	public static int maxCallsInAnyWindow(List<Long> nanoTimes, Duration window) {
		List<Long> sorted = new ArrayList<>(nanoTimes);
		Collections.sort(sorted);
		long windowNanos = window.toNanos();
		int max = 0;
		int end = 0;
		for (int start = 0; start < sorted.size(); start++) {
			while (end < sorted.size() && sorted.get(end) < sorted.get(start) + windowNanos) {
				end++;
			}
			max = Math.max(max, end - start);
		}
		return max;
	}

}
