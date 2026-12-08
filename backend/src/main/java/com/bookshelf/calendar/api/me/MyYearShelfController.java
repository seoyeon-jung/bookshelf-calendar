package com.bookshelf.calendar.api.me;

import com.bookshelf.calendar.auth.LoginMember;
import com.bookshelf.calendar.common.error.BusinessException;
import com.bookshelf.calendar.common.error.ErrorCode;
import com.bookshelf.calendar.domain.reading.YearShelfQueryService;
import lombok.RequiredArgsConstructor;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * 내 연간 책장 (기획서 4.8, #41). 사용자는 세션의 LoginMember로만 정한다 (요청의 userId를 받지 않는다).
 */
@RestController
@RequiredArgsConstructor
public class MyYearShelfController {

	/** 받는 연도의 범위. 캘린더의 month 범위(2000-01~2099-12)와 같다 */
	static final int MIN_YEAR = 2000;
	static final int MAX_YEAR = 2099;

	private final YearShelfQueryService yearShelfQueryService;

	/**
	 * year는 정수. 숫자가 아니면(abc, 2026.0) 타입 변환 오류, 비었거나 없으면 필수 파라미터 누락으로 400 INVALID_REQUEST
	 */
	@GetMapping("/api/me/year-shelf")
	public YearShelfResponse yearShelf(@AuthenticationPrincipal LoginMember loginMember,
			@RequestParam Integer year, @RequestParam(defaultValue = "false") boolean deferInfo) {
		if (year < MIN_YEAR || year > MAX_YEAR) {
			throw new BusinessException(ErrorCode.INVALID_REQUEST);
		}
		return YearShelfResponse.from(yearShelfQueryService.findYear(loginMember.memberId(), year, deferInfo));
	}

}
