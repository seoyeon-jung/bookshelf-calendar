package com.bookshelf.calendar.api.me;

import com.bookshelf.calendar.domain.reading.FinishedOn;
import jakarta.validation.constraints.AssertTrue;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import java.time.LocalDate;
import java.time.YearMonth;

/**
 * 빠른 등록 요청 (#37). 완독 월(finishedMonth, "yyyy-MM")과 완독일(finishedDate, "yyyy-MM-dd") 중 정확히 하나만 받는다.
 * 형식이 틀리면 역직렬화 단계에서 400이다. 범위(2000-01 이후, 오늘(KST) 이전)는 Clock이 필요해 서비스가 확인한다.
 * userId·isbn13·제목 등은 받지 않는다 (보내도 무시).
 * @param itemId YES24 상품 번호
 */
public record QuickDoneRequest(@NotNull @Positive Long itemId, YearMonth finishedMonth, LocalDate finishedDate) {

	/** 둘 다·둘 다 없음은 MethodArgumentNotValidException → 400 */
	@AssertTrue
	public boolean isExactlyOneFinished() {
		return (finishedMonth == null) != (finishedDate == null);
	}

	/** 검증을 통과한 뒤에만 부른다 */
	public FinishedOn finishedOn() {
		return (finishedMonth != null) ? FinishedOn.ofMonth(finishedMonth) : FinishedOn.ofDay(finishedDate);
	}

}
