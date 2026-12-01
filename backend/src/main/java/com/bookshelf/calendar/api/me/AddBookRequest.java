package com.bookshelf.calendar.api.me;

import com.bookshelf.calendar.domain.userbook.UserBookStatus;
import jakarta.validation.constraints.AssertTrue;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;

/**
 * 서재 담기 요청. isbn13·제목·userId 등은 받지 않는다 (보내도 무시. isbn13은 서버가 YES24로 확인해 채운다).
 * @param itemId YES24 상품 번호
 * @param status WISH 또는 READING. 생략·null이면 WISH. DONE은 완독일·회독이 필요해 다른 흐름에서 만든다
 */
public record AddBookRequest(@NotNull @Positive Long itemId, UserBookStatus status) {

	/** 처음 담을 때 허용하는 상태인지. 위반하면 MethodArgumentNotValidException → 400 */
	@AssertTrue
	public boolean isStatusAddable() {
		return status == null || status == UserBookStatus.WISH || status == UserBookStatus.READING;
	}

	public UserBookStatus resolvedStatus() {
		return status == null ? UserBookStatus.WISH : status;
	}

}
