package com.bookshelf.calendar.api.me;

import com.bookshelf.calendar.domain.member.Member;
import com.bookshelf.calendar.domain.member.ShelfVisibility;

public record MeResponse(Long id, String nickname, ShelfVisibility shelfVisibility) {

	public static MeResponse from(Member member) {
		return new MeResponse(member.getId(), member.getNickname(), member.getShelfVisibility());
	}

}
