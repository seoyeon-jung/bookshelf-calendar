package com.bookshelf.calendar.api.me;

import com.bookshelf.calendar.auth.LoginMember;
import com.bookshelf.calendar.common.error.BusinessException;
import com.bookshelf.calendar.common.error.ErrorCode;
import com.bookshelf.calendar.domain.reading.CalendarQueryService;
import java.time.YearMonth;
import lombok.RequiredArgsConstructor;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * 내 월별 책장 캘린더 (기획서 4.5, #29). 사용자는 세션의 LoginMember로만 정한다 (요청의 userId를 받지 않는다).
 */
@RestController
@RequiredArgsConstructor
public class MyCalendarController {

	/**
	 * 받는 달의 범위. 서비스 기간보다 넉넉하게 두되, 이웃 달 날짜 계산이 MySQL DATE 범위(1000-01-01~9999-12-31)를 넘어 500이
	 * 나는 값(0000-01, 9999-12 등)은 막는다
	 */
	static final YearMonth MIN_MONTH = YearMonth.of(2000, 1);
	static final YearMonth MAX_MONTH = YearMonth.of(2099, 12);

	private final CalendarQueryService calendarQueryService;

	/**
	 * month는 yyyy-MM. Spring의 YearMonth 포맷터(YearMonth.parse)가 바꾸고, 형식이 틀리면(2026-13, abc) 타입 변환 오류로 400
	 * INVALID_REQUEST
	 */
	@GetMapping("/api/me/calendar")
	public CalendarResponse calendar(@AuthenticationPrincipal LoginMember loginMember,
			@RequestParam YearMonth month) {
		if (month.isBefore(MIN_MONTH) || month.isAfter(MAX_MONTH)) {
			throw new BusinessException(ErrorCode.INVALID_REQUEST);
		}
		return CalendarResponse.from(month, calendarQueryService.findMonth(loginMember.memberId(), month));
	}

}
