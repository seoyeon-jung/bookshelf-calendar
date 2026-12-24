package com.bookshelf.calendar.api.me;

/**
 * 회원 탈퇴 결과 (#124). 이 응답이 오면 계정과 기록은 모두 지워진 것이다.
 * @param kakaoUnlinked false면 카카오 쪽 연결이 남아 있을 수 있어 화면에서 안내한다
 */
public record WithdrawResponse(boolean kakaoUnlinked) {
}
