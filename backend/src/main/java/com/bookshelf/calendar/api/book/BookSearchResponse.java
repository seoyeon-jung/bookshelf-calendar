package com.bookshelf.calendar.api.book;

import com.bookshelf.calendar.external.booksearch.BookSearchResult;
import com.bookshelf.calendar.external.booksearch.BookSummary;
import java.util.List;

/**
 * 도서 검색 API 응답. 외부 클라이언트 DTO(BookSummary)와 API 계약을 분리한다 (외부 API가 바뀌어도 응답 형태 유지).
 * 판형·책등 이미지는 검색 화면에서 쓰지 않아 넣지 않는다.
 * @param totalCount 외부 API가 알려준 전체 건수. 978/979(도서) 필터 전 근사치라 실제 결과 수와 다를 수 있다
 * @param hasNext page * size < totalCount (근사치 기준이라 다음 페이지가 비어 있을 수 있다)
 * @param attribution 목록 하단 출처 표기 ("도서 정보 제공: 예스24")
 */
public record BookSearchResponse(List<Item> items, int page, int size, boolean hasNext, int totalCount,
		Attribution attribution) {

	static final Attribution YES24_ATTRIBUTION = new Attribution("도서 정보 제공: 예스24", "https://www.yes24.com");

	/**
	 * @param publishDate yyyy-MM-dd, 없으면 null
	 * @param detailUrl 예스24 상품 상세 페이지 (책마다 출처 링크)
	 */
	public record Item(long itemId, String isbn13, String title, String subTitle, String author, String publisher,
			String publishDate, Integer pages, String coverUrl, String detailUrl) {

		static Item from(BookSummary book) {
			return new Item(book.itemId(), book.isbn13(), book.title(), book.subTitle(), book.author(),
					book.publisher(), (book.publishDate() == null) ? null : book.publishDate().toString(),
					book.pages(), book.coverUrl(), book.detailUrl());
		}

	}

	public record Attribution(String text, String url) {
	}

	static BookSearchResponse from(BookSearchResult result, int page, int size) {
		List<Item> items = result.items().stream().map(Item::from).toList();
		boolean hasNext = (long) page * size < result.totalCount();
		return new BookSearchResponse(items, page, size, hasNext, result.totalCount(), YES24_ATTRIBUTION);
	}

}
