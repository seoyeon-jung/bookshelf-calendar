package com.bookshelf.calendar.domain.userbook;

import static com.bookshelf.calendar.domain.userbook.UserBookStatus.DONE;
import static com.bookshelf.calendar.domain.userbook.UserBookStatus.PAUSED;
import static com.bookshelf.calendar.domain.userbook.UserBookStatus.READING;
import static com.bookshelf.calendar.domain.userbook.UserBookStatus.WISH;
import static org.assertj.core.api.Assertions.assertThat;

import java.util.Set;
import org.junit.jupiter.api.Test;

/**
 * 상태 전이표 (기획서 4.2). 허용: WISH→READING, READING→PAUSED, PAUSED→READING, READING→DONE. 그 외(같은 상태 포함)는 불가.
 */
class UserBookStatusTest {

	private static final Set<String> ALLOWED = Set.of("WISH->READING", "READING->PAUSED", "PAUSED->READING",
			"READING->DONE");

	@Test
	void 허용된_4가지_전이만_가능하다() {
		for (UserBookStatus from : UserBookStatus.values()) {
			for (UserBookStatus to : UserBookStatus.values()) {
				String key = from + "->" + to;
				assertThat(from.canTransitionTo(to)).as(key).isEqualTo(ALLOWED.contains(key));
			}
		}
	}

	@Test
	void 같은_상태로의_전이와_재독과_WISH로의_전이는_불가() {
		assertThat(READING.canTransitionTo(READING)).isFalse();
		assertThat(DONE.canTransitionTo(READING)).isFalse();
		assertThat(PAUSED.canTransitionTo(WISH)).isFalse();
		assertThat(WISH.canTransitionTo(DONE)).isFalse();
	}

}
