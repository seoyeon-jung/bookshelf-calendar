package com.bookshelf.calendar.external.booksearch;

/**
 * 외부 도서 검색 실패의 공통 부모.
 * 메시지는 고정 문구이고 원인 예외를 연결하지 않는다: 원인 메시지에는 요청 URL(검색어)이나 응답 본문이 들어갈 수 있다.
 */
public abstract class BookSearchException extends RuntimeException {

	protected BookSearchException(String message) {
		super(message);
	}

}
