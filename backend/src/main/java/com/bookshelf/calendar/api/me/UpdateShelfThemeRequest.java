package com.bookshelf.calendar.api.me;

import com.bookshelf.calendar.domain.member.ShelfTheme;
import jakarta.validation.constraints.NotNull;

/** 서재 디자인 변경 요청 (#146). 목록에 없는 값은 본문을 읽는 단계에서 400이 된다 */
public record UpdateShelfThemeRequest(@NotNull ShelfTheme shelfTheme) {
}
