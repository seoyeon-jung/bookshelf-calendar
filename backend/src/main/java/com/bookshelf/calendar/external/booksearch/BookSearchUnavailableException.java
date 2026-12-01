package com.bookshelf.calendar.external.booksearch;

/**
 * 외부 API 장애: 연결·응답 타임아웃, 연결 실패, 5xx, 예상과 다른 응답 형식. 나중에 재시도할 수 있다.
 */
public class BookSearchUnavailableException extends BookSearchException {

	public BookSearchUnavailableException() {
		super("도서 검색 서비스를 일시적으로 사용할 수 없습니다.");
	}

}
