package com.bookshelf.calendar.domain.reading;

import com.bookshelf.calendar.domain.book.BookSource;
import java.time.LocalDate;

/**
 * 연간 책장 조회 결과 한 줄 = 회독 하나 (#41). DB에 있는 식별자와 사용자 기록만 담는다 (YES24 상품 정보 없음).
 * @param finishedAt 완독일. MONTH면 그 달 1일, YEAR면 그 해 1월 1일. 지금 읽는 책(reading)이면 null
 * @param finishedPrecision DAY | MONTH | YEAR. 지금 읽는 책이면 null
 * @param itemId YES24 상품번호. CUSTOM 책은 null
 * @param customTitle CUSTOM 책의 사용자가 입력한 제목. YES24 책은 null
 * @param customPageCount CUSTOM 책의 사용자가 입력한 쪽수. 없으면 null
 */
public record YearShelfRow(LocalDate finishedAt, FinishedPrecision finishedPrecision, int cycleNo, Long userBookId,
		Long bookId, BookSource source, Long itemId, String customTitle, Integer customPageCount) {
}
