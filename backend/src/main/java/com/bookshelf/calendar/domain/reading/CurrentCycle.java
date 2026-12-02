package com.bookshelf.calendar.domain.reading;

import java.time.LocalDate;

/**
 * 서재 항목의 현재 회독(cycle_no가 가장 큰 회독) 요약. 엔티티 대신 조회 결과로 넘긴다.
 */
public record CurrentCycle(Long userBookId, int cycleNo, LocalDate startedAt, LocalDate finishedAt,
		FinishedPrecision finishedPrecision) {

	public static CurrentCycle from(ReadingCycle cycle) {
		return new CurrentCycle(cycle.getUserBook().getId(), cycle.getCycleNo(), cycle.getStartedAt(),
				cycle.getFinishedAt(), cycle.getFinishedPrecision());
	}

}
