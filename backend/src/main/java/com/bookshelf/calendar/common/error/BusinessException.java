package com.bookshelf.calendar.common.error;

import lombok.Getter;

/**
 * 규칙상 예상된 실패(없는 책, 이미 담은 책, 외부 API 한도 등)를 ErrorCode로 전달한다. 전역 핸들러가 ErrorCode의 상태·문구로 응답한다.
 * 메시지는 코드 이름만 쓴다 (입력값·상품 정보를 넣지 않는다).
 */
@Getter
public class BusinessException extends RuntimeException {

	private final ErrorCode errorCode;

	public BusinessException(ErrorCode errorCode) {
		super(errorCode.getCode());
		this.errorCode = errorCode;
	}

}
