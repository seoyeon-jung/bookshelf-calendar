package com.bookshelf.calendar.api.me;

import com.bookshelf.calendar.domain.reading.FinishedOn;
import jakarta.validation.constraints.AssertTrue;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.stream.Stream;

/**
 * 완독한 날 고치기 요청 (#159). 완독 시점은 빠른 등록({@link QuickDoneRequest})과 같은 세 필드 중 정확히 하나만 받는다.
 * @param cycleNo 고칠 회독 (다시 읽은 책은 회독마다 완독 시점이 있다)
 */
public record ChangeFinishedRequest(@NotNull @Positive Integer cycleNo, YearMonth finishedMonth,
		LocalDate finishedDate, @Min(2000) @Max(9999) Integer finishedYear) {

	@AssertTrue
	public boolean isExactlyOneFinished() {
		return Stream.of(finishedMonth, finishedDate, finishedYear).filter(value -> value != null).count() == 1;
	}

	/** 검증을 통과한 뒤에만 부른다 */
	public FinishedOn finishedOn() {
		if (finishedMonth != null) {
			return FinishedOn.ofMonth(finishedMonth);
		}
		return (finishedDate != null) ? FinishedOn.ofDay(finishedDate) : FinishedOn.ofYear(finishedYear);
	}

}
