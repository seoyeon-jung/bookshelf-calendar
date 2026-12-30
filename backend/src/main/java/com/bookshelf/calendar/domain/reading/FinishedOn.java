package com.bookshelf.calendar.domain.reading;

import java.time.LocalDate;
import java.time.YearMonth;
import java.util.Objects;

/**
 * 완독 시점과 그 정밀도 (빠른 등록, #37). 월만 아는 완독(MONTH)은 그 달 1일, 해만 아는 완독(YEAR, #47)은 그 해 1월 1일로
 * 저장한다 (기획서 4.8).
 * @param date finished_at에 저장할 날짜
 * @param precision DAY(그날), MONTH(그 달, date는 1일) 또는 YEAR(그 해, date는 1월 1일)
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

	/** 그 해에 완독 (달도 모름): 그 해 1월 1일, YEAR */
	public static FinishedOn ofYear(int year) {
		return new FinishedOn(LocalDate.of(year, 1, 1), FinishedPrecision.YEAR);
	}

	/**
	 * 완독했을 수 있는 가장 늦은 날 (#159). 달만 알면 그 달 말일, 해만 알면 12월 31일이다.
	 * 가장 이른 날은 date다 (MONTH는 1일, YEAR는 1월 1일로 저장하므로)
	 */
	public LocalDate latest() {
		return switch (precision) {
			case DAY -> date;
			case MONTH -> YearMonth.from(date).atEndOfMonth();
			case YEAR -> LocalDate.of(date.getYear(), 12, 31);
		};
	}

	/** 그날 완독: DAY */
	public static FinishedOn ofDay(LocalDate date) {
		return new FinishedOn(date, FinishedPrecision.DAY);
	}

}
