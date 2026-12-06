package com.bookshelf.calendar.external.booksearch;

import lombok.Getter;

/**
 * 우리 쪽 원인(API 키 없음·무효, 잘못된 파라미터)으로 외부 API가 요청을 거부함. 재시도해도 풀리지 않는다.
 */
@Getter
public class BookSearchRequestRejectedException extends BookSearchException {

	/** 외부 API 오류 코드 (예: AUTH_002, PARAM_001). 호출 전에 거부했거나 코드가 없으면 null */
	private final String errorCode;

	public BookSearchRequestRejectedException(String errorCode) {
		super("도서 검색 요청이 거부되었습니다.");
		this.errorCode = errorCode;
	}

}
