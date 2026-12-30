package com.bookshelf.calendar.api.me;

import com.bookshelf.calendar.domain.reading.CurrentCycle;

/** 완독한 날 고치기 응답 (#159). 고친 회독만 담는다 (책 정보 없음) */
public record ChangeFinishedResponse(Long userBookId, MyBookListResponse.Cycle cycle) {

	static ChangeFinishedResponse from(CurrentCycle cycle) {
		return new ChangeFinishedResponse(cycle.userBookId(), MyBookListResponse.Cycle.from(cycle));
	}

}
