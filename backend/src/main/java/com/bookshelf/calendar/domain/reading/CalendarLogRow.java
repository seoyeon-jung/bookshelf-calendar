package com.bookshelf.calendar.domain.reading;

import com.bookshelf.calendar.domain.book.BookSource;
import java.time.LocalDate;

/**
 * 월별 캘린더 조회 결과 한 줄 = 하루 기록 하나 (#29). DB에 있는 식별자와 사용자 기록만 담는다 (YES24 상품 정보 없음).
 * @param logId 기록 id (#73 화면에서 고치기·지우기)
 * @param memo 사용자가 쓴 메모. 없으면 null
 * @param itemId YES24 상품번호. CUSTOM 책은 null
 * @param customTitle CUSTOM 책의 사용자가 입력한 제목. YES24 책은 null
 * @param customPageCount CUSTOM 책의 사용자가 입력한 쪽수. 없으면 null
 */
public record CalendarLogRow(Long logId, LocalDate readDate, Integer startPage, Integer endPage, String memo,
		int cycleNo, Long userBookId, Long bookId, BookSource source, Long itemId, String customTitle,
		Integer customPageCount) {
}
