package com.bookshelf.calendar.api.me;

import jakarta.validation.constraints.AssertTrue;

/**
 * 내 정보 수정 요청 (#111). 지금은 닉네임만 바꾼다. id·userId는 받지 않는다 (보내도 무시).
 * 앞뒤 공백은 빼고 1~20자. 글자 수는 이모지도 한 글자로 세려고 코드 포인트로 센다 (@Size는 UTF-16 단위라 이모지를 2로 센다).
 */
public record UpdateMeRequest(String nickname) {

	static final int NICKNAME_MAX = 20;

	public UpdateMeRequest {
		nickname = (nickname == null) ? null : nickname.strip();
	}

	/** 줄바꿈 등 제어 문자가 있거나, 폭이 없는 글자·공백뿐이라 화면에 보이지 않으면 거절한다 */
	@AssertTrue
	public boolean isNicknameValid() {
		return nickname != null && nickname.codePointCount(0, nickname.length()) <= NICKNAME_MAX
				&& nickname.codePoints().noneMatch(Character::isISOControl)
				&& nickname.codePoints().anyMatch(UpdateMeRequest::isVisible);
	}

	private static boolean isVisible(int codePoint) {
		return Character.getType(codePoint) != Character.FORMAT && !Character.isWhitespace(codePoint)
				&& !Character.isSpaceChar(codePoint);
	}

}
