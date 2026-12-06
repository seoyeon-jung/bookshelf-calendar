package com.bookshelf.calendar.domain.reading;

public enum FinishedPrecision {
	DAY,
	/** 2026 책장 빠른 등록: finished_at = 해당 월 1일 */
	MONTH,
	/** 2026 책장 빠른 등록 "기억 안 나요" (#47): finished_at = 그 해 1월 1일 (실제 날짜가 아님) */
	YEAR
}
