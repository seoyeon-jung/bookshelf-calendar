package com.bookshelf.calendar.api.me;

import com.bookshelf.calendar.domain.book.BookSource;
import com.bookshelf.calendar.domain.book.info.BookInfo;
import com.bookshelf.calendar.domain.reading.CalendarQueryService;
import com.bookshelf.calendar.domain.reading.CurrentCycle;
import com.bookshelf.calendar.domain.reading.FinishedPrecision;
import com.bookshelf.calendar.domain.userbook.ShelfQueryService.ShelfItem;
import com.bookshelf.calendar.domain.userbook.ShelfRow;
import com.bookshelf.calendar.domain.userbook.UserBookStatus;
import com.bookshelf.calendar.external.booksearch.BookSummary;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;

/**
 * 내 서재 목록 응답. 엔티티를 그대로 내보내지 않고, 상품 정보는 YES24에서 조회한 값을 응답에만 담는다 (DB 저장 없음).
 * @param attribution 목록 하단 출처 표기 ("도서 정보 제공: 예스24")
 */
public record MyBookListResponse(List<Item> items, Attribution attribution) {

	/** BookSearchResponse와 같은 값. 공용으로 옮기면 검색 응답까지 바뀌어 이번 범위에서는 따로 둔다 */
	static final Attribution YES24_ATTRIBUTION = new Attribution("도서 정보 제공: 예스24", "https://www.yes24.com");

	private static final String YES24_DETAIL_URL = "https://www.yes24.com/product/goods/";

	/**
	 * @param addedAt 서재에 담은 시각
	 * @param itemId YES24 상품번호. CUSTOM 책은 null
	 * @param detailUrl 예스24 상품 상세 링크. DB의 itemId로 만들어 도서 정보 조회가 실패해도 있다. CUSTOM 책은 null
	 * @param currentCycle 현재 회독(cycle_no 최대). WISH는 null
	 * @param bookInfo 도서 정보. 조회 실패·CUSTOM 책이면 null
	 * @param bookInfoUnavailableReason YES24 책인데 bookInfo가 null일 때 이유. 그 밖에는 null
	 * @param color 책등 색 토큰 키 ("spine-1" ~ "spine-6"). 달력과 같은 규칙(book id 기준)이라 같은 책은 같은 색이다
	 */
	public record Item(Long userBookId, UserBookStatus status, LocalDateTime addedAt, BookSource source, Long itemId,
			String detailUrl, Cycle currentCycle, Info bookInfo, BookInfoUnavailableReason bookInfoUnavailableReason,
			String color) {

		static Item from(ShelfItem item) {
			ShelfRow row = item.row();
			String detailUrl = (row.itemId() == null) ? null : YES24_DETAIL_URL + row.itemId();
			Info info = null;
			BookInfoUnavailableReason reason = null;
			if (item.bookInfo() != null) {
				switch (item.bookInfo()) {
					case BookInfo.Found(BookSummary book) -> info = Info.from(book);
					case BookInfo.Missing(BookInfo.MissingReason missing) -> reason = BookInfoUnavailableReason.from(missing);
				}
			}
			return new Item(row.userBookId(), row.status(), row.addedAt(), row.source(), row.itemId(), detailUrl,
					Cycle.from(item.currentCycle()), info, reason, CalendarQueryService.colorKey(row.bookId()));
		}

	}

	/** 회독 요약. 날짜는 "yyyy-MM-dd" */
	public record Cycle(int cycleNo, LocalDate startedAt, LocalDate finishedAt, FinishedPrecision finishedPrecision) {

		static Cycle from(CurrentCycle cycle) {
			return (cycle == null) ? null
					: new Cycle(cycle.cycleNo(), cycle.startedAt(), cycle.finishedAt(), cycle.finishedPrecision());
		}

	}

	/** 화면 표시용 도서 정보 (책등 그리기에 쓰는 판형 포함). 응답에만 담고 저장하지 않는다 */
	public record Info(String title, String subTitle, String author, String publisher, String coverUrl,
			String spineUrl, Integer pages, Integer width, Integer length, Integer height) {

		static Info from(BookSummary book) {
			return new Info(book.title(), book.subTitle(), book.author(), book.publisher(), book.coverUrl(),
					book.spineUrl(), book.pages(), book.width(), book.length(), book.height());
		}

	}

	/**
	 * 도서 정보가 없는 이유. 내부 구분(한도 초과·장애·대기 시간 초과)은 드러내지 않고 화면에 필요한 것만 남긴다.
	 * NOT_FOUND: 상품이 없음 ("정보 없음"), TEMPORARY: 잠시 후 다시 조회하면 보일 수 있음, PENDING: 아직 불러오지 않음 (#98)
	 */
	public enum BookInfoUnavailableReason {

		NOT_FOUND,
		TEMPORARY,
		/** 아직 불러오지 않음 (#98, deferInfo=true 응답만). 화면이 GET /api/me/books/info로 채운다 */
		PENDING;

		static BookInfoUnavailableReason from(BookInfo.MissingReason reason) {
			return switch (reason) {
				case NOT_FOUND -> NOT_FOUND;
				case RATE_LIMITED, UNAVAILABLE, TIMEOUT -> TEMPORARY;
				case PENDING -> PENDING;
			};
		}

	}

	public record Attribution(String text, String url) {
	}

	static MyBookListResponse from(List<ShelfItem> items) {
		return new MyBookListResponse(items.stream().map(Item::from).toList(), YES24_ATTRIBUTION);
	}

}
