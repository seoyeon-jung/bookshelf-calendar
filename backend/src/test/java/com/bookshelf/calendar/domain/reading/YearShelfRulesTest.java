package com.bookshelf.calendar.domain.reading;

import static org.assertj.core.api.Assertions.assertThat;

import com.bookshelf.calendar.domain.book.BookSource;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import org.junit.jupiter.api.Test;

/**
 * 연간 책장 규칙 (#41). Spring 없이 계산만 확인한다.
 * <ul>
 * <li>선반 안 정렬: DAY는 완독일 순, MONTH(그 달 어느 날)는 끝. 같으면 userBookId, cycleNo 순</li>
 * <li>totalFinished: 회독 수 (재독하면 두 번 센다)</li>
 * <li>mostReadMonths: 완독이 가장 많은 달 모두(오름차순), 0권이면 빈 목록과 0</li>
 * <li>rereadBooks: 그 해에 cycleNo 2 이상인 회독을 끝낸 서로 다른 책 수</li>
 * </ul>
 */
class YearShelfRulesTest {

	private static YearShelfRow row(long userBookId, int cycleNo, String date, FinishedPrecision precision) {
		return new YearShelfRow(LocalDate.parse(date), precision, cycleNo, userBookId, userBookId, BookSource.YES24,
				900000000L + userBookId, null, null);
	}

	@Test
	void 선반_안은_DAY_날짜순_다음_MONTH_같으면_userBookId_cycleNo_순() {
		List<YearShelfRow> rows = new ArrayList<>(List.of(row(1, 1, "2026-05-01", FinishedPrecision.MONTH),
				row(2, 1, "2026-05-20", FinishedPrecision.DAY), row(3, 2, "2026-05-01", FinishedPrecision.MONTH),
				row(3, 1, "2026-05-01", FinishedPrecision.MONTH), row(4, 1, "2026-05-01", FinishedPrecision.DAY),
				row(5, 1, "2026-05-20", FinishedPrecision.DAY)));

		rows.sort(YearShelfQueryService.SHELF_ORDER);

		assertThat(rows).extracting(r -> r.userBookId() + "-" + r.cycleNo())
			.containsExactly("4-1", "2-1", "5-1", "1-1", "3-1", "3-2");
	}

	@Test
	void 완독이_없으면_요약은_0과_빈_목록() {
		YearShelfQueryService.Summary summary = YearShelfQueryService.summarize(List.of());

		assertThat(summary.totalFinished()).isZero();
		assertThat(summary.mostReadMonths()).isEmpty();
		assertThat(summary.mostReadCount()).isZero();
		assertThat(summary.rereadBooks()).isZero();
	}

	@Test
	void 가장_많이_읽은_달이_동률이면_모두_오름차순() {
		YearShelfQueryService.Summary summary = YearShelfQueryService.summarize(List.of(
				row(1, 1, "2026-09-02", FinishedPrecision.DAY), row(2, 1, "2026-02-01", FinishedPrecision.MONTH),
				row(3, 1, "2026-09-01", FinishedPrecision.MONTH), row(4, 1, "2026-02-14", FinishedPrecision.DAY),
				row(5, 1, "2026-11-30", FinishedPrecision.DAY)));

		assertThat(summary.totalFinished()).isEqualTo(5);
		assertThat(summary.mostReadMonths()).containsExactly(2, 9);
		assertThat(summary.mostReadCount()).isEqualTo(2);
	}

	@Test
	void 총_완독은_회독_수이고_재독은_2회독_이상을_끝낸_서로_다른_책_수() {
		YearShelfQueryService.Summary summary = YearShelfQueryService.summarize(List.of(
				// 책 1: 한 해에 1·2·3회독 → 완독 3, 재독 책 1
				row(1, 1, "2026-01-05", FinishedPrecision.DAY), row(1, 2, "2026-04-05", FinishedPrecision.DAY),
				row(1, 3, "2026-08-05", FinishedPrecision.DAY),
				// 책 2: 1회독은 지난해, 2회독만 올해 → 재독 책
				row(2, 2, "2026-03-01", FinishedPrecision.MONTH),
				// 책 3: 1회독만 → 재독 아님
				row(3, 1, "2026-03-10", FinishedPrecision.DAY)));

		assertThat(summary.totalFinished()).isEqualTo(5);
		assertThat(summary.rereadBooks()).isEqualTo(2);
		assertThat(summary.mostReadMonths()).containsExactly(3);
		assertThat(summary.mostReadCount()).isEqualTo(2);
	}

}
