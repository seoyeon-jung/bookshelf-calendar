package com.bookshelf.calendar.api.me;

import com.bookshelf.calendar.domain.userbook.UserBookService;
import com.bookshelf.calendar.domain.userbook.UserBookStatus;

/** 서재 담기 응답. 상품 정보(제목 등)는 넣지 않는다 */
public record AddBookResponse(Long userBookId, Long bookId, long itemId, UserBookStatus status) {

	public static AddBookResponse from(UserBookService.Added added) {
		return new AddBookResponse(added.userBookId(), added.bookId(), added.itemId(), added.status());
	}

}
