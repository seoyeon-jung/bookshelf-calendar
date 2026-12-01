package com.bookshelf.calendar.common.error;

import org.springframework.http.ResponseEntity;

/**
 * 공통 오류 응답 본문: {"status": 401, "code": "UNAUTHORIZED", "message": "로그인이 필요합니다."}
 */
public record ErrorResponse(int status, String code, String message) {

	public static ErrorResponse from(ErrorCode errorCode) {
		return new ErrorResponse(errorCode.getStatus().value(), errorCode.getCode(), errorCode.getMessage());
	}

	public static ResponseEntity<ErrorResponse> toResponseEntity(ErrorCode errorCode) {
		return ResponseEntity.status(errorCode.getStatus()).body(from(errorCode));
	}

}
