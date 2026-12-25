package com.bookshelf.calendar.api.me;

import com.bookshelf.calendar.domain.member.Avatar;

/** 프로필 캐릭터 변경 요청 (#146). null이면 고른 것을 지우고 달마다 그 달의 띠 동물로 돌아간다. 목록에 없는 값은 400 */
public record UpdateAvatarRequest(Avatar avatar) {
}
