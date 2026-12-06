package com.bookshelf.calendar.domain.userbook;

import java.util.Map;
import java.util.Set;

/**
 * 서재 상태. 허용 전이표는 기획서 4.2의 4가지만 둔다. 재독(DONE→READING)은 표에 넣지 않고 재독 엔드포인트
 * (UserBook.reread)로만 허용한다 (#20).
 */
public enum UserBookStatus {

	READING,
	PAUSED,
	DONE,
	WISH;

	/** 상태 → 바꿀 수 있는 다음 상태. 같은 상태로의 전이는 넣지 않는다 (409) */
	private static final Map<UserBookStatus, Set<UserBookStatus>> TRANSITIONS = Map.of(
			WISH, Set.of(READING),
			READING, Set.of(PAUSED, DONE),
			PAUSED, Set.of(READING),
			DONE, Set.of());

	public boolean canTransitionTo(UserBookStatus target) {
		return TRANSITIONS.get(this).contains(target);
	}

}
