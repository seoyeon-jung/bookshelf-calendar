package com.bookshelf.calendar.domain.reading;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;

/**
 * 월별 캘린더 책등 규칙 (#29, 기획서 4.5). Spring 없이 계산만 확인한다.
 * <ul>
 * <li>heightLevel: ~200 / ~350 / ~500 / 501 이상 → 1~4, 쪽수를 모르면 2</li>
 * <li>color: book id % 6 + 1 → "spine-N"</li>
 * <li>pagesRead: 시작·끝 쪽이 둘 다 있으면 end - start + 1, 아니면 null</li>
 * </ul>
 */
class CalendarRulesTest {

	@Test
	void 쪽수_구간별_heightLevel() {
		assertThat(CalendarQueryService.heightLevel(1)).isEqualTo(1);
		assertThat(CalendarQueryService.heightLevel(200)).isEqualTo(1);
		assertThat(CalendarQueryService.heightLevel(201)).isEqualTo(2);
		assertThat(CalendarQueryService.heightLevel(350)).isEqualTo(2);
		assertThat(CalendarQueryService.heightLevel(351)).isEqualTo(3);
		assertThat(CalendarQueryService.heightLevel(500)).isEqualTo(3);
		assertThat(CalendarQueryService.heightLevel(501)).isEqualTo(4);
		assertThat(CalendarQueryService.heightLevel(3000)).isEqualTo(4);
	}

	@Test
	void 쪽수를_모르면_heightLevel_2() {
		assertThat(CalendarQueryService.heightLevel(null)).isEqualTo(2);
		assertThat(CalendarQueryService.heightLevel(0)).isEqualTo(2);
		assertThat(CalendarQueryService.heightLevel(-5)).isEqualTo(2);
	}

	@Test
	void 색은_book_id로_정해지는_토큰_키() {
		assertThat(CalendarQueryService.colorKey(1L)).isEqualTo("spine-2");
		assertThat(CalendarQueryService.colorKey(5L)).isEqualTo("spine-6");
		assertThat(CalendarQueryService.colorKey(6L)).isEqualTo("spine-1");
		assertThat(CalendarQueryService.colorKey(12L)).isEqualTo("spine-1");
		assertThat(CalendarQueryService.colorKey(13L)).isEqualTo(CalendarQueryService.colorKey(1L));
	}

	@Test
	void 읽은_쪽수는_양끝_포함() {
		assertThat(CalendarQueryService.pagesRead(10, 29)).isEqualTo(20);
		assertThat(CalendarQueryService.pagesRead(5, 5)).isEqualTo(1);
		assertThat(CalendarQueryService.pagesRead(10, null)).isNull();
		assertThat(CalendarQueryService.pagesRead(null, 29)).isNull();
		assertThat(CalendarQueryService.pagesRead(null, null)).isNull();
	}

}
