package com.bookshelf.calendar.api.me;

import com.bookshelf.calendar.domain.userbook.UserBookService;
import com.bookshelf.calendar.domain.userbook.UserBookStatus;

/**
 * 빠른 등록 응답. 상품 정보(제목 등)는 넣지 않는다 (YES24를 다시 부르지 않는다).
 * @param fromWish 위시리스트(WISH)에 있던 책을 DONE으로 전환했으면 true
 */
public record QuickDoneResponse(Long userBookId, Long bookId, long itemId, UserBookStatus status,
		MyBookListResponse.Cycle currentCycle, boolean fromWish) {

	static QuickDoneResponse from(UserBookService.QuickDone done) {
		return new QuickDoneResponse(done.userBookId(), done.bookId(), done.itemId(), done.status(),
				MyBookListResponse.Cycle.from(done.currentCycle()), done.fromWish());
	}

}
