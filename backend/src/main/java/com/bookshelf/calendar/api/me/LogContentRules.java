package com.bookshelf.calendar.api.me;

/** 하루 기록 요청의 공통 검증 규칙 (기록·수정) */
final class LogContentRules {

	static final int MEMO_MAX = 1000;

	private LogContentRules() {
	}

	static boolean pageRangeValid(Integer startPage, Integer endPage) {
		return startPage == null || endPage == null || startPage <= endPage;
	}

}
