package com.bookshelf.calendar.external.booksearch;

import java.util.List;

/**
 * 도서 검색 결과 한 페이지.
 * @param items 978/979 필터를 통과한 도서
 * @param page 현재 페이지 (1부터)
 * @param pageSize 요청한 페이지 크기
 * @param totalCount 외부 API가 알려준 전체 건수. 978/979 필터 전 근사치라 items 합계와 다를 수 있다
 */
public record BookSearchResult(List<BookSummary> items, int page, int pageSize, int totalCount) {

	public BookSearchResult {
		items = List.copyOf(items);
	}

	public static BookSearchResult empty(int page, int pageSize) {
		return new BookSearchResult(List.of(), page, pageSize, 0);
	}

}
