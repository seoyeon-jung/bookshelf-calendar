package com.bookshelf.calendar.api.me;

import com.bookshelf.calendar.domain.member.Avatar;
import com.bookshelf.calendar.domain.member.Member;
import com.bookshelf.calendar.domain.member.ShelfTheme;
import com.bookshelf.calendar.domain.member.ShelfVisibility;
import java.time.LocalDate;

/**
 * @param joinedAt 가입한 날 (yyyy-MM-dd). 카카오 회원번호 등 로그인 식별자는 담지 않는다
 * @param avatar 고른 캐릭터. null이면 달마다 그 달의 띠 동물 (#146)
 */
public record MeResponse(Long id, String nickname, ShelfVisibility shelfVisibility, LocalDate joinedAt,
		ShelfTheme shelfTheme, Avatar avatar) {

	public static MeResponse from(Member member) {
		return new MeResponse(member.getId(), member.getNickname(), member.getShelfVisibility(),
				member.getCreatedAt().toLocalDate(), member.getShelfTheme(), member.getAvatar());
	}

}
