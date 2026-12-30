package com.bookshelf.calendar.api.me;

import com.bookshelf.calendar.domain.reading.ReadingLogService;
import jakarta.validation.constraints.AssertTrue;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.Size;
import java.time.LocalDate;

/** 완독한 책에 읽은 날 추가 요청 (#159). 쪽수·메모 규칙은 기록하기({@link CreateLogRequest})와 같다 */
public record AddFinishedLogRequest(@NotNull @Positive Integer cycleNo, @NotNull LocalDate readDate,
		@Min(1) Integer startPage, @Min(1) Integer endPage, @Size(max = LogContentRules.MEMO_MAX) String memo) {

	/** 둘 다 있을 때만 startPage ≤ endPage */
	@AssertTrue
	public boolean isPageRangeValid() {
		return LogContentRules.pageRangeValid(startPage, endPage);
	}

	public ReadingLogService.Content content() {
		return new ReadingLogService.Content(startPage, endPage, memo);
	}

}
