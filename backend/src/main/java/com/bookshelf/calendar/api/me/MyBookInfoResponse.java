package com.bookshelf.calendar.api.me;

import com.bookshelf.calendar.api.me.MyBookListResponse.BookInfoUnavailableReason;
import com.bookshelf.calendar.api.me.MyBookListResponse.Info;
import com.bookshelf.calendar.domain.book.info.BookInfo;
import com.bookshelf.calendar.domain.userbook.ShelfQueryService.BookInfoItem;
import com.bookshelf.calendar.external.booksearch.BookSummary;
import java.util.List;

/**
 * GET /api/me/books/info 응답 (#98 점진 로딩). 서재 목록·연간 책장이 PENDING으로 비워 둔 도서 정보를 채운다.
 * 화면 표시용으로만 담고 저장하지 않는다 (YES24 상품 정보 저장 금지)
 */
public record MyBookInfoResponse(List<Item> items) {

	/**
	 * @param bookInfo 도서 정보. 조회 실패면 null (사유는 bookInfoUnavailableReason)
	 * @param heightLevel 책 분량 단계 1~4 (쪽수를 모르면 2). 연간 책장 책등 높이에 쓴다
	 */
	public record Item(Long userBookId, Info bookInfo, BookInfoUnavailableReason bookInfoUnavailableReason,
			int heightLevel) {

		static Item from(BookInfoItem item) {
			Info info = null;
			BookInfoUnavailableReason reason = null;
			switch (item.bookInfo()) {
				case BookInfo.Found(BookSummary book) -> info = Info.from(book);
				case BookInfo.Missing(BookInfo.MissingReason missing) -> reason = BookInfoUnavailableReason.from(missing);
			}
			return new Item(item.userBookId(), info, reason, item.heightLevel());
		}

	}

	static MyBookInfoResponse from(List<BookInfoItem> items) {
		return new MyBookInfoResponse(items.stream().map(Item::from).toList());
	}

}
