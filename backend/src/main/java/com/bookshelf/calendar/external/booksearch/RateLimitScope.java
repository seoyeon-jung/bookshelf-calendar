package com.bookshelf.calendar.external.booksearch;

/**
 * 어떤 호출 한도를 넘었는지.
 */
public enum RateLimitScope {

	/** 초당 한도. 잠시 후 재시도 가능 */
	PER_SECOND,
	/** 일일 한도. 자정(한도 초기화)까지 재시도 불가 */
	DAILY,
	/** 429였지만 어느 한도인지 응답에서 알 수 없음 */
	UNKNOWN

}
