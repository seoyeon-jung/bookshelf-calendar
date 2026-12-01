package com.bookshelf.calendar.common.error;

import lombok.Getter;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;

/**
 * API 오류 응답의 코드 목록. 프론트는 status가 아니라 code로 분기한다.
 */
@Getter
@RequiredArgsConstructor
public enum ErrorCode {

	UNAUTHORIZED(HttpStatus.UNAUTHORIZED, "UNAUTHORIZED", "로그인이 필요합니다."),
	ACCESS_DENIED(HttpStatus.FORBIDDEN, "ACCESS_DENIED", "접근 권한이 없습니다."),
	/** CSRF 토큰이 없거나 맞지 않음. 권한 부족(ACCESS_DENIED)과 달리 새로고침(토큰 재발급) 후 재시도로 풀린다 */
	INVALID_CSRF_TOKEN(HttpStatus.FORBIDDEN, "INVALID_CSRF_TOKEN", "요청이 만료되었습니다. 새로고침 후 다시 시도해 주세요.");

	private final HttpStatus status;
	private final String code;
	private final String message;

}
