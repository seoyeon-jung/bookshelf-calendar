package com.bookshelf.calendar.domain.userbook;

import com.bookshelf.calendar.domain.book.BookSource;
import java.time.LocalDateTime;

/**
 * 서재 목록 조회 결과 한 줄 (DB에 있는 식별자·기록만. 상품 정보 없음).
 * @param itemId YES24 상품번호. CUSTOM 책은 null
 * @param bookId book.id (책등 색 계산용, 응답에는 내보내지 않는다)
 */
public record ShelfRow(Long userBookId, UserBookStatus status, LocalDateTime addedAt, BookSource source,
		Long itemId, Long bookId) {
}
