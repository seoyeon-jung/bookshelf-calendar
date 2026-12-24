package com.bookshelf.calendar.api.me;

import com.bookshelf.calendar.domain.reading.ReadingLogService;
import jakarta.validation.constraints.AssertTrue;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.time.LocalDate;

/**
 * 하루 기록 요청. 사용자와 회독은 서버가 정한다 (userId·cycleId를 받지 않는다). 미래 날짜는 KST 시계로 서비스가 거른다.
 * 쪽수는 둘 다 선택이고 하나만 보내도 된다. 메모 길이는 Java 문자열 길이(UTF-16 단위)로 센다.
 */
public record CreateLogRequest(@NotNull Long userBookId, @NotNull LocalDate readDate, @Min(1) Integer startPage,
		@Min(1) Integer endPage, @Size(max = LogContentRules.MEMO_MAX) String memo, Boolean finished) {

	/** 이 기록과 함께 완독할지 (#94). 보내지 않으면 false (기존 요청과 호환) */
	public boolean finishedOrFalse() {
		return Boolean.TRUE.equals(finished);
	}

	/** 둘 다 있을 때만 startPage ≤ endPage */
	@AssertTrue
	public boolean isPageRangeValid() {
		return LogContentRules.pageRangeValid(startPage, endPage);
	}

	public ReadingLogService.Content content() {
		return new ReadingLogService.Content(startPage, endPage, memo);
	}

}
