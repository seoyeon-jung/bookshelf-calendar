package com.bookshelf.calendar.external.booksearch;

import lombok.Getter;

/**
 * 외부 API 호출 한도 초과 (HTTP 429).
 */
@Getter
public class BookSearchRateLimitException extends BookSearchException {

	private final RateLimitScope scope;

	public BookSearchRateLimitException(RateLimitScope scope) {
		super("도서 검색 호출 한도를 초과했습니다.");
		this.scope = scope;
	}

}
