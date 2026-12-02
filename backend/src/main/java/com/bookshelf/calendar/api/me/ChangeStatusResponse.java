package com.bookshelf.calendar.api.me;

import com.bookshelf.calendar.domain.userbook.UserBookStatus;
import com.bookshelf.calendar.domain.userbook.UserBookStatusService;

/**
 * 서재 상태 변경 응답. 상태와 현재 회독만 담는다 (책 정보 없음 → YES24를 부르지 않는다).
 */
public record ChangeStatusResponse(Long userBookId, UserBookStatus status, MyBookListResponse.Cycle currentCycle) {

	static ChangeStatusResponse from(UserBookStatusService.Changed changed) {
		return new ChangeStatusResponse(changed.userBookId(), changed.status(),
				MyBookListResponse.Cycle.from(changed.currentCycle()));
	}

}
