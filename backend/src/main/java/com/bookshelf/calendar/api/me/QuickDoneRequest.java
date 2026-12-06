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
 * 빠른 등록 요청 (#37, #47). 완독 월(finishedMonth, "yyyy-MM"), 완독일(finishedDate, "yyyy-MM-dd"), 완독 연도(finishedYear,
 * 예: 2026. 달을 모를 때) 중 정확히 하나만 받는다.
 * 형식이 틀리면 역직렬화 단계에서 400이다. 범위(2000-01-01 이후, 오늘(KST) 이전)는 Clock이 필요해 서비스가 확인한다.
 * finishedYear의 @Min·@Max는 LocalDate로 만들 수 없는 값(DateTimeException → 500)을 검증 단계에서 400으로 막는 용도다.
 * userId·isbn13·제목 등은 받지 않는다 (보내도 무시).
 * @param itemId YES24 상품 번호
 */
public record QuickDoneRequest(@NotNull @Positive Long itemId, YearMonth finishedMonth, LocalDate finishedDate,
		@Min(2000) @Max(9999) Integer finishedYear) {

	/** 둘 이상·하나도 없음은 MethodArgumentNotValidException → 400 */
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
