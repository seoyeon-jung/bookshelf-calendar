package com.bookshelf.calendar.domain.reading;

import java.time.LocalDate;
import java.time.YearMonth;
import java.util.Objects;

/**
 * 완독 시점과 그 정밀도 (빠른 등록, #37). 월만 아는 완독(MONTH)은 그 달 1일로 저장한다 (기획서 4.8).
 * @param date finished_at에 저장할 날짜
 * @param precision DAY(그날) 또는 MONTH(그 달, date는 1일)
 */
public record FinishedOn(LocalDate date, FinishedPrecision precision) {

	public FinishedOn {
		Objects.requireNonNull(date);
		Objects.requireNonNull(precision);
	}

	/** 그 달에 완독 (날짜는 모름): 그 달 1일, MONTH */
	public static FinishedOn ofMonth(YearMonth month) {
		return new FinishedOn(month.atDay(1), FinishedPrecision.MONTH);
	}

	/** 그날 완독: DAY */
	public static FinishedOn ofDay(LocalDate date) {
		return new FinishedOn(date, FinishedPrecision.DAY);
	}

}
