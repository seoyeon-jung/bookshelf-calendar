package com.bookshelf.calendar.api.me;

import com.bookshelf.calendar.domain.reading.ReadingLogService;
import java.time.LocalDate;

/** 하루 기록 응답 (엔티티 대신). 상품 정보는 넣지 않는다 */
public record LogResponse(Long logId, Long userBookId, int cycleNo, LocalDate readDate, Integer startPage,
		Integer endPage, String memo) {

	public static LogResponse from(ReadingLogService.Saved saved) {
		return new LogResponse(saved.logId(), saved.userBookId(), saved.cycleNo(), saved.readDate(),
				saved.startPage(), saved.endPage(), saved.memo());
	}

}
