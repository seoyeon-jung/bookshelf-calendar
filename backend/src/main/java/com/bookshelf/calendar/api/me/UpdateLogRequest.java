package com.bookshelf.calendar.api.me;

import com.bookshelf.calendar.domain.reading.ReadingLogService;
import jakarta.validation.constraints.AssertTrue;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.Size;
import java.time.LocalDate;

/**
 * 하루 기록 수정 요청. 쪽수·메모는 전체 교체다: 보내지 않았거나 null인 필드는 지운다. 책은 바꿀 수 없다.
 * @param readDate 옮길 날짜 (#159). 보내지 않으면 날짜는 그대로다 (기존 요청과 호환)
 */
public record UpdateLogRequest(@Min(1) Integer startPage, @Min(1) Integer endPage,
		@Size(max = LogContentRules.MEMO_MAX) String memo, LocalDate readDate) {

	/** 둘 다 있을 때만 startPage ≤ endPage */
	@AssertTrue
	public boolean isPageRangeValid() {
		return LogContentRules.pageRangeValid(startPage, endPage);
	}

	public ReadingLogService.Content content() {
		return new ReadingLogService.Content(startPage, endPage, memo);
	}

}
