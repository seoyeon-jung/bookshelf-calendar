package com.bookshelf.calendar.api.me;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.nullValue;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.BDDMockito.given;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.oauth2Login;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.bookshelf.calendar.TestcontainersConfiguration;
import com.bookshelf.calendar.auth.LoginMember;
import com.bookshelf.calendar.domain.member.Member;
import com.bookshelf.calendar.domain.member.MemberRepository;
import com.bookshelf.calendar.external.booksearch.BookSearchClient;
import com.bookshelf.calendar.external.booksearch.BookSearchRateLimitException;
import com.bookshelf.calendar.external.booksearch.BookSearchUnavailableException;
import com.bookshelf.calendar.external.booksearch.BookSummary;
import com.bookshelf.calendar.external.booksearch.RateLimitScope;
import jakarta.persistence.EntityManagerFactory;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.HashMap;
import java.util.Map;
import java.util.Optional;
import org.hibernate.SessionFactory;
import org.hibernate.stat.Statistics;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.simple.SimpleJdbcInsert;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.RequestPostProcessor;

/**
 * GET /api/me/year-shelf?year=yyyy: 연간 책장 (#41).
 * 데이터는 JDBC로 직접 넣는다 (완독일·정밀도·회독 번호를 자유롭게 만들려고).
 * BookInfoService 캐시는 컨텍스트에서 공유되므로 테스트마다 서로 다른 itemId(941xxxxxx)를 쓴다.
 * 테스트 구성(@MockitoBean BookSearchClient 하나)은 다른 API 테스트와 같게 두어 컨텍스트를 공유한다.
 * 도서 정보는 가짜 값("샘플 도서 {itemId}")만 쓰고 실제 YES24를 호출하지 않는다.
 * jsonPath의 months 인덱스는 0부터라 months[2]가 3월이다.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
class MyYearShelfApiTest {

	private static final String PATH = "/api/me/year-shelf";

	@Autowired
	MockMvc mockMvc;

	@Autowired
	MemberRepository memberRepository;

	@Autowired
	JdbcTemplate jdbcTemplate;

	@Autowired
	EntityManagerFactory entityManagerFactory;

	@MockitoBean
	BookSearchClient bookSearchClient;

	@AfterEach
	void cleanUp() {
		// FK 순서: reading_log -> reading_cycle -> user_book -> book -> users
		jdbcTemplate.update("DELETE FROM reading_log");
		jdbcTemplate.update("DELETE FROM reading_cycle");
		jdbcTemplate.update("DELETE FROM user_book");
		jdbcTemplate.update("DELETE FROM book");
		memberRepository.deleteAllInBatch();
	}

	// --- 도우미 ---

	private Long member(String oauthId) {
		return memberRepository.save(Member.create("독자", "KAKAO", oauthId)).getId();
	}

	private static RequestPostProcessor login(Long memberId) {
		return oauth2Login().oauth2User(new LoginMember(memberId));
	}

	private static BookSummary book(long itemId, Integer pages) {
		return new BookSummary(itemId, "978" + String.format("%010d", itemId), "샘플 도서 " + itemId, null, "테스트 저자",
				"테스트출판사", LocalDate.of(2026, 1, 1), pages, 130, 200, 15, "국내도서-소설",
				"https://image.yes24.com/goods/" + itemId + "/L", "https://image.yes24.com/goods/" + itemId + "/SIDE/L",
				"https://www.yes24.com/product/goods/" + itemId);
	}

	private void found(long itemId, Integer pages) {
		given(bookSearchClient.findByItemId(itemId)).willReturn(Optional.of(book(itemId, pages)));
	}

	private long insert(String table, Map<String, Object> values) {
		return new SimpleJdbcInsert(jdbcTemplate).withTableName(table)
			.usingGeneratedKeyColumns("id")
			.executeAndReturnKey(values)
			.longValue();
	}

	private long yes24Book(long itemId) {
		Map<String, Object> values = new HashMap<>();
		values.put("source", "YES24");
		values.put("isbn13", "978" + String.format("%010d", itemId));
		values.put("yes24_item_id", itemId);
		values.put("created_at", LocalDateTime.of(2026, 1, 1, 0, 0));
		return insert("book", values);
	}

	private long customBook(Long ownerId, Integer pageCount) {
		Map<String, Object> values = new HashMap<>();
		values.put("source", "CUSTOM");
		values.put("owner_user_id", ownerId);
		values.put("custom_title", "직접 입력한 책");
		values.put("custom_page_count", pageCount);
		values.put("created_at", LocalDateTime.of(2026, 1, 1, 0, 0));
		return insert("book", values);
	}

	private long userBook(Long memberId, long bookId, String status) {
		return insert("user_book", Map.of("user_id", memberId, "book_id", bookId, "status", status, "created_at",
				LocalDateTime.of(2026, 1, 1, 0, 0)));
	}

	/** @param precision "DAY" | "MONTH" | "YEAR" | null (끝나지 않은 회독) */
	private long cycle(long userBookId, Long memberId, int cycleNo, LocalDate finishedAt, String precision) {
		Map<String, Object> values = new HashMap<>();
		values.put("user_book_id", userBookId);
		values.put("user_id", memberId);
		values.put("cycle_no", cycleNo);
		values.put("started_at", null);
		values.put("finished_at", finishedAt);
		values.put("finished_precision", precision);
		return insert("reading_cycle", values);
	}

	/** 그날 완독한 YES24 책 (DONE, 회독 1, DAY). 반환: [userBookId, bookId] */
	private long[] doneOnDay(Long memberId, long itemId, LocalDate finishedAt) {
		long bookId = yes24Book(itemId);
		long ub = userBook(memberId, bookId, "DONE");
		cycle(ub, memberId, 1, finishedAt, "DAY");
		return new long[] { ub, bookId };
	}

	/** 그 달에 완독한 YES24 책 (빠른 등록과 같게 1일·MONTH로 저장). 반환: [userBookId, bookId] */
	private long[] doneInMonth(Long memberId, long itemId, int year, int month) {
		long bookId = yes24Book(itemId);
		long ub = userBook(memberId, bookId, "DONE");
		cycle(ub, memberId, 1, LocalDate.of(year, month, 1), "MONTH");
		return new long[] { ub, bookId };
	}

	/** 그 해 언젠가에 완독한 YES24 책 (빠른 등록 "기억 안 나요"와 같게 1월 1일·YEAR로 저장). 반환: [userBookId, bookId] */
	private long[] doneInYear(Long memberId, long itemId, int year) {
		long bookId = yes24Book(itemId);
		long ub = userBook(memberId, bookId, "DONE");
		cycle(ub, memberId, 1, LocalDate.of(year, 1, 1), "YEAR");
		return new long[] { ub, bookId };
	}

	/** 읽는 중인 YES24 책 (READING, 회독 1, 완독일 없음). 반환: [userBookId, bookId] */
	private long[] reading(Long memberId, long itemId) {
		long bookId = yes24Book(itemId);
		long ub = userBook(memberId, bookId, "READING");
		cycle(ub, memberId, 1, null, null);
		return new long[] { ub, bookId };
	}

	private ResultActions yearShelf(Long memberId, String year) throws Exception {
		return mockMvc.perform(get(PATH).param("year", year).with(login(memberId)));
	}

	private static String color(long bookId) {
		return "spine-" + (bookId % 6 + 1);
	}

	// --- 핵심: 월별 선반 ---

	@Test
	void 삼월_MONTH_1권과_DAY_1권_칠월_1권이면_3월_2권_7월_1권_나머지는_빈_배열() throws Exception {
		Long me = member("ys-basic");
		long[] marchMonth = doneInMonth(me, 941000001L, 2026, 3);
		long[] marchDay = doneOnDay(me, 941000002L, LocalDate.of(2026, 3, 14));
		long[] july = doneOnDay(me, 941000003L, LocalDate.of(2026, 7, 2));
		found(941000001L, 300);
		found(941000002L, 600);
		found(941000003L, 150);

		ResultActions result = yearShelf(me, "2026").andExpect(status().isOk())
			.andExpect(jsonPath("$.year").value(2026))
			.andExpect(jsonPath("$.months.length()").value(12))
			.andExpect(jsonPath("$.months[2].month").value(3))
			.andExpect(jsonPath("$.months[2].books.length()").value(2))
			// 선반 안: DAY는 날짜순, MONTH(그 달 어느 날)는 끝
			.andExpect(jsonPath("$.months[2].books[0].userBookId").value(marchDay[0]))
			.andExpect(jsonPath("$.months[2].books[0].cycleNo").value(1))
			.andExpect(jsonPath("$.months[2].books[0].title").value("샘플 도서 941000002"))
			.andExpect(jsonPath("$.months[2].books[0].color").value(color(marchDay[1])))
			.andExpect(jsonPath("$.months[2].books[0].heightLevel").value(4))
			.andExpect(jsonPath("$.months[2].books[0].finishedAt").value("2026-03-14"))
			.andExpect(jsonPath("$.months[2].books[0].finishedPrecision").value("DAY"))
			.andExpect(jsonPath("$.months[2].books[0].bookInfoUnavailableReason").value(nullValue()))
			.andExpect(jsonPath("$.months[2].books[0].detailUrl")
				.value("https://www.yes24.com/product/goods/941000002"))
			.andExpect(jsonPath("$.months[2].books[1].userBookId").value(marchMonth[0]))
			.andExpect(jsonPath("$.months[2].books[1].heightLevel").value(2))
			.andExpect(jsonPath("$.months[2].books[1].finishedAt").value("2026-03-01"))
			.andExpect(jsonPath("$.months[2].books[1].finishedPrecision").value("MONTH"))
			.andExpect(jsonPath("$.months[6].month").value(7))
			.andExpect(jsonPath("$.months[6].books.length()").value(1))
			.andExpect(jsonPath("$.months[6].books[0].userBookId").value(july[0]))
			.andExpect(jsonPath("$.months[6].books[0].heightLevel").value(1))
			.andExpect(jsonPath("$.reading.length()").value(0))
			.andExpect(jsonPath("$.summary.totalFinished").value(3))
			.andExpect(jsonPath("$.summary.mostReadMonths.length()").value(1))
			.andExpect(jsonPath("$.summary.mostReadMonths[0]").value(3))
			.andExpect(jsonPath("$.summary.mostReadCount").value(2))
			.andExpect(jsonPath("$.summary.rereadBooks").value(0))
			.andExpect(jsonPath("$.attribution.text").value("도서 정보 제공: 예스24"))
			.andExpect(jsonPath("$.attribution.url").value("https://www.yes24.com"));
		for (int i = 0; i < 12; i++) {
			result.andExpect(jsonPath("$.months[" + i + "].month").value(i + 1));
			if (i != 2 && i != 6) {
				result.andExpect(jsonPath("$.months[" + i + "].books.length()").value(0));
			}
		}
	}

	@Test
	void 재독한_책은_회독_1은_2월_회독_2는_9월_선반에_각각_있고_재독_1() throws Exception {
		Long me = member("ys-reread");
		long bookId = yes24Book(941000011L);
		long ub = userBook(me, bookId, "DONE");
		cycle(ub, me, 1, LocalDate.of(2026, 2, 10), "DAY");
		cycle(ub, me, 2, LocalDate.of(2026, 9, 5), "DAY");
		found(941000011L, 300);

		yearShelf(me, "2026").andExpect(status().isOk())
			.andExpect(jsonPath("$.months[1].books.length()").value(1))
			.andExpect(jsonPath("$.months[1].books[0].userBookId").value(ub))
			.andExpect(jsonPath("$.months[1].books[0].cycleNo").value(1))
			.andExpect(jsonPath("$.months[8].books.length()").value(1))
			.andExpect(jsonPath("$.months[8].books[0].userBookId").value(ub))
			.andExpect(jsonPath("$.months[8].books[0].cycleNo").value(2))
			// 같은 책은 회독이 달라도 같은 색
			.andExpect(jsonPath("$.months[1].books[0].color").value(color(bookId)))
			.andExpect(jsonPath("$.months[8].books[0].color").value(color(bookId)))
			.andExpect(jsonPath("$.summary.totalFinished").value(2))
			.andExpect(jsonPath("$.summary.rereadBooks").value(1));
	}

	@Test
	void 재독은_이전_회독이_지난해여도_그_해에_2회독_이상을_끝낸_책으로_센다() throws Exception {
		Long me = member("ys-reread-cross");
		long ub = userBook(me, yes24Book(941000021L), "DONE");
		cycle(ub, me, 1, LocalDate.of(2025, 11, 3), "DAY");
		cycle(ub, me, 2, LocalDate.of(2026, 4, 3), "MONTH");
		given(bookSearchClient.findByItemId(anyLong())).willReturn(Optional.empty());

		yearShelf(me, "2026").andExpect(status().isOk())
			.andExpect(jsonPath("$.months[3].books.length()").value(1))
			.andExpect(jsonPath("$.months[3].books[0].cycleNo").value(2))
			.andExpect(jsonPath("$.summary.totalFinished").value(1))
			.andExpect(jsonPath("$.summary.rereadBooks").value(1));
		yearShelf(me, "2025").andExpect(status().isOk())
			.andExpect(jsonPath("$.months[10].books.length()").value(1))
			.andExpect(jsonPath("$.summary.rereadBooks").value(0));
	}

	// --- 핵심: 포함 범위 ---

	@Test
	void 다른_해_완독과_완독일_없는_회독은_빠지고_READING_책은_reading에만_있다() throws Exception {
		Long me = member("ys-scope");
		doneOnDay(me, 941000031L, LocalDate.of(2025, 12, 31));
		doneOnDay(me, 941000032L, LocalDate.of(2027, 1, 1));
		doneInMonth(me, 941000033L, 2025, 12);
		long[] firstDay = doneOnDay(me, 941000034L, LocalDate.of(2026, 1, 1));
		long[] lastDay = doneOnDay(me, 941000035L, LocalDate.of(2026, 12, 31));
		long[] readingBook = reading(me, 941000036L);
		// 쉬는 중인 책(완독일 없음)은 선반에도 reading에도 없다
		long paused = userBook(me, yes24Book(941000037L), "PAUSED");
		cycle(paused, me, 1, null, null);
		// 재독 중인 책: 지난 회독은 선반에, 지금 회독(2)은 reading에
		long rereading = userBook(me, yes24Book(941000038L), "READING");
		cycle(rereading, me, 1, LocalDate.of(2026, 5, 5), "DAY");
		cycle(rereading, me, 2, null, null);
		found(941000036L, 420);
		given(bookSearchClient.findByItemId(941000038L)).willReturn(Optional.empty());

		yearShelf(me, "2026").andExpect(status().isOk())
			.andExpect(jsonPath("$.months[0].books.length()").value(1))
			.andExpect(jsonPath("$.months[0].books[0].userBookId").value(firstDay[0]))
			.andExpect(jsonPath("$.months[4].books.length()").value(1))
			.andExpect(jsonPath("$.months[4].books[0].userBookId").value(rereading))
			.andExpect(jsonPath("$.months[4].books[0].cycleNo").value(1))
			.andExpect(jsonPath("$.months[11].books.length()").value(1))
			.andExpect(jsonPath("$.months[11].books[0].userBookId").value(lastDay[0]))
			.andExpect(jsonPath("$.summary.totalFinished").value(3))
			// reading: READING만, userBookId 오름차순, 지금 회독 번호
			.andExpect(jsonPath("$.reading.length()").value(2))
			.andExpect(jsonPath("$.reading[0].userBookId").value(readingBook[0]))
			.andExpect(jsonPath("$.reading[0].cycleNo").value(1))
			.andExpect(jsonPath("$.reading[0].title").value("샘플 도서 941000036"))
			.andExpect(jsonPath("$.reading[0].color").value(color(readingBook[1])))
			.andExpect(jsonPath("$.reading[0].heightLevel").value(3))
			.andExpect(jsonPath("$.reading[0].detailUrl").value("https://www.yes24.com/product/goods/941000036"))
			.andExpect(jsonPath("$.reading[1].userBookId").value(rereading))
			.andExpect(jsonPath("$.reading[1].cycleNo").value(2));

		verify(bookSearchClient, never()).findByItemId(941000031L);
		verify(bookSearchClient, never()).findByItemId(941000032L);
		verify(bookSearchClient, never()).findByItemId(941000033L);
		verify(bookSearchClient, never()).findByItemId(941000037L);
	}

	@Test
	void 완독이_없는_해는_빈_12칸과_0_요약과_출처() throws Exception {
		Long me = member("ys-empty");

		ResultActions result = yearShelf(me, "2026").andExpect(status().isOk())
			.andExpect(jsonPath("$.months.length()").value(12))
			.andExpect(jsonPath("$.reading.length()").value(0))
			.andExpect(jsonPath("$.summary.totalFinished").value(0))
			.andExpect(jsonPath("$.summary.mostReadMonths.length()").value(0))
			.andExpect(jsonPath("$.summary.mostReadCount").value(0))
			.andExpect(jsonPath("$.summary.rereadBooks").value(0))
			.andExpect(jsonPath("$.attribution.text").value("도서 정보 제공: 예스24"));
		for (int i = 0; i < 12; i++) {
			result.andExpect(jsonPath("$.months[" + i + "].books.length()").value(0));
		}
		verify(bookSearchClient, never()).findByItemId(anyLong());
	}

	// --- 선반 안 정렬 ---

	@Test
	void 선반_안은_DAY_날짜순_다음_MONTH이고_같으면_userBookId_순() throws Exception {
		Long me = member("ys-order");
		long[] monthA = doneInMonth(me, 941000041L, 2026, 5);
		long[] day20 = doneOnDay(me, 941000042L, LocalDate.of(2026, 5, 20));
		long[] monthB = doneInMonth(me, 941000043L, 2026, 5);
		long[] day3 = doneOnDay(me, 941000044L, LocalDate.of(2026, 5, 3));
		long[] day20b = doneOnDay(me, 941000045L, LocalDate.of(2026, 5, 20));
		given(bookSearchClient.findByItemId(anyLong())).willReturn(Optional.empty());

		yearShelf(me, "2026").andExpect(status().isOk())
			.andExpect(jsonPath("$.months[4].books.length()").value(5))
			.andExpect(jsonPath("$.months[4].books[0].userBookId").value(day3[0]))
			.andExpect(jsonPath("$.months[4].books[1].userBookId").value(day20[0]))
			.andExpect(jsonPath("$.months[4].books[2].userBookId").value(day20b[0]))
			.andExpect(jsonPath("$.months[4].books[3].userBookId").value(monthA[0]))
			.andExpect(jsonPath("$.months[4].books[4].userBookId").value(monthB[0]));
	}

	@Test
	void 가장_많이_읽은_달이_동률이면_모두_오름차순() throws Exception {
		Long me = member("ys-tie");
		doneOnDay(me, 941000051L, LocalDate.of(2026, 7, 1));
		doneOnDay(me, 941000052L, LocalDate.of(2026, 3, 1));
		doneInMonth(me, 941000053L, 2026, 7);
		doneInMonth(me, 941000054L, 2026, 3);
		doneOnDay(me, 941000055L, LocalDate.of(2026, 10, 1));
		given(bookSearchClient.findByItemId(anyLong())).willReturn(Optional.empty());

		yearShelf(me, "2026").andExpect(status().isOk())
			.andExpect(jsonPath("$.summary.totalFinished").value(5))
			.andExpect(jsonPath("$.summary.mostReadMonths.length()").value(2))
			.andExpect(jsonPath("$.summary.mostReadMonths[0]").value(3))
			.andExpect(jsonPath("$.summary.mostReadMonths[1]").value(7))
			.andExpect(jsonPath("$.summary.mostReadCount").value(2));
	}

	// --- 핵심: 책 정보 조회 실패 ---

	@Test
	void 책_정보_조회가_실패해도_200이고_title만_null_나머지는_그대로() throws Exception {
		Long me = member("ys-fail");
		long[] down = doneOnDay(me, 941000061L, LocalDate.of(2026, 6, 1));
		long[] limited = doneOnDay(me, 941000062L, LocalDate.of(2026, 6, 2));
		long[] missing = doneInMonth(me, 941000063L, 2026, 6);
		long[] ok = reading(me, 941000064L);
		given(bookSearchClient.findByItemId(941000061L)).willThrow(new BookSearchUnavailableException());
		given(bookSearchClient.findByItemId(941000062L))
			.willThrow(new BookSearchRateLimitException(RateLimitScope.PER_SECOND));
		given(bookSearchClient.findByItemId(941000063L)).willReturn(Optional.empty());
		found(941000064L, 100);

		yearShelf(me, "2026").andExpect(status().isOk())
			.andExpect(jsonPath("$.months[5].books.length()").value(3))
			.andExpect(jsonPath("$.months[5].books[0].userBookId").value(down[0]))
			.andExpect(jsonPath("$.months[5].books[0].title").value(nullValue()))
			.andExpect(jsonPath("$.months[5].books[0].bookInfoUnavailableReason").value("TEMPORARY"))
			.andExpect(jsonPath("$.months[5].books[0].cycleNo").value(1))
			.andExpect(jsonPath("$.months[5].books[0].color").value(color(down[1])))
			.andExpect(jsonPath("$.months[5].books[0].heightLevel").value(2))
			.andExpect(jsonPath("$.months[5].books[0].finishedAt").value("2026-06-01"))
			// 상품 상세 링크는 DB의 itemId로 만들어 조회 실패와 관계없이 있다
			.andExpect(jsonPath("$.months[5].books[0].detailUrl")
				.value("https://www.yes24.com/product/goods/941000061"))
			.andExpect(jsonPath("$.months[5].books[1].userBookId").value(limited[0]))
			.andExpect(jsonPath("$.months[5].books[1].title").value(nullValue()))
			.andExpect(jsonPath("$.months[5].books[1].bookInfoUnavailableReason").value("TEMPORARY"))
			.andExpect(jsonPath("$.months[5].books[2].userBookId").value(missing[0]))
			.andExpect(jsonPath("$.months[5].books[2].title").value(nullValue()))
			.andExpect(jsonPath("$.months[5].books[2].bookInfoUnavailableReason").value("NOT_FOUND"))
			.andExpect(jsonPath("$.reading[0].userBookId").value(ok[0]))
			.andExpect(jsonPath("$.reading[0].title").value("샘플 도서 941000064"))
			.andExpect(jsonPath("$.reading[0].heightLevel").value(1))
			.andExpect(jsonPath("$.summary.totalFinished").value(3))
			.andExpect(jsonPath("$.summary.mostReadMonths[0]").value(6));
	}

	// --- 책등 이미지·실제 크기 (#79) ---

	@Test
	void 책등_이미지와_실제_크기는_도서_정보가_있을_때만_응답에_담고_조회_실패와_CUSTOM은_null() throws Exception {
		Long me = member("ys-spine");
		long[] done = doneOnDay(me, 941000301L, LocalDate.of(2026, 4, 1));
		long[] missing = doneOnDay(me, 941000302L, LocalDate.of(2026, 4, 2));
		long[] now = reading(me, 941000303L);
		long customBookId = customBook(me, 300);
		long customUb = userBook(me, customBookId, "DONE");
		cycle(customUb, me, 1, LocalDate.of(2026, 4, 3), "DAY");
		found(941000301L, 150);
		given(bookSearchClient.findByItemId(941000302L)).willReturn(Optional.empty());
		found(941000303L, 150);

		// 샘플 판형: 세로(length) 200mm, 두께(height) 15mm
		yearShelf(me, "2026").andExpect(status().isOk())
			.andExpect(jsonPath("$.months[3].books.length()").value(3))
			.andExpect(jsonPath("$.months[3].books[0].userBookId").value(done[0]))
			.andExpect(jsonPath("$.months[3].books[0].spineUrl")
				.value("https://image.yes24.com/goods/941000301/SIDE/L"))
			.andExpect(jsonPath("$.months[3].books[0].coverUrl").value("https://image.yes24.com/goods/941000301/L"))
			.andExpect(jsonPath("$.months[3].books[0].lengthMm").value(200))
			.andExpect(jsonPath("$.months[3].books[0].thicknessMm").value(15))
			.andExpect(jsonPath("$.months[3].books[1].userBookId").value(missing[0]))
			.andExpect(jsonPath("$.months[3].books[1].spineUrl").value(nullValue()))
			.andExpect(jsonPath("$.months[3].books[1].coverUrl").value(nullValue()))
			.andExpect(jsonPath("$.months[3].books[1].lengthMm").value(nullValue()))
			.andExpect(jsonPath("$.months[3].books[1].thicknessMm").value(nullValue()))
			.andExpect(jsonPath("$.months[3].books[2].userBookId").value(customUb))
			.andExpect(jsonPath("$.months[3].books[2].spineUrl").value(nullValue()))
			.andExpect(jsonPath("$.months[3].books[2].coverUrl").value(nullValue()))
			.andExpect(jsonPath("$.months[3].books[2].lengthMm").value(nullValue()))
			.andExpect(jsonPath("$.months[3].books[2].thicknessMm").value(nullValue()))
			.andExpect(jsonPath("$.reading[0].userBookId").value(now[0]))
			.andExpect(jsonPath("$.reading[0].spineUrl").value("https://image.yes24.com/goods/941000303/SIDE/L"))
			.andExpect(jsonPath("$.reading[0].coverUrl").value("https://image.yes24.com/goods/941000303/L"))
			.andExpect(jsonPath("$.reading[0].lengthMm").value(200))
			.andExpect(jsonPath("$.reading[0].thicknessMm").value(15));
	}

	// --- CUSTOM 책 ---

	@Test
	void 직접_등록한_책은_YES24를_부르지_않고_DB의_제목과_쪽수를_쓴다() throws Exception {
		Long me = member("ys-custom");
		long bookId = customBook(me, 400);
		long ub = userBook(me, bookId, "DONE");
		cycle(ub, me, 1, LocalDate.of(2026, 8, 8), "DAY");
		long readingBookId = customBook(me, null);
		long readingUb = userBook(me, readingBookId, "READING");
		cycle(readingUb, me, 1, null, null);

		yearShelf(me, "2026").andExpect(status().isOk())
			.andExpect(jsonPath("$.months[7].books[0].userBookId").value(ub))
			.andExpect(jsonPath("$.months[7].books[0].title").value("직접 입력한 책"))
			.andExpect(jsonPath("$.months[7].books[0].heightLevel").value(3))
			.andExpect(jsonPath("$.months[7].books[0].color").value(color(bookId)))
			.andExpect(jsonPath("$.months[7].books[0].bookInfoUnavailableReason").value(nullValue()))
			.andExpect(jsonPath("$.months[7].books[0].detailUrl").value(nullValue()))
			.andExpect(jsonPath("$.reading[0].userBookId").value(readingUb))
			.andExpect(jsonPath("$.reading[0].title").value("직접 입력한 책"))
			.andExpect(jsonPath("$.reading[0].heightLevel").value(2))
			.andExpect(jsonPath("$.reading[0].detailUrl").value(nullValue()));

		verify(bookSearchClient, never()).findByItemId(anyLong());
	}

	// --- 핵심: 소유권 ---

	@Test
	void 다른_사용자의_완독과_읽는_책은_섞이지_않는다() throws Exception {
		Long me = member("ys-me");
		Long other = member("ys-other");
		long sharedBook = yes24Book(941000071L);
		long mine = userBook(me, sharedBook, "DONE");
		cycle(mine, me, 1, LocalDate.of(2026, 4, 4), "DAY");
		// 같은 책(book 행 공유)을 다른 사용자도 같은 달에 완독 + 다른 사용자만 가진 완독·읽는 책
		long theirs = userBook(other, sharedBook, "DONE");
		cycle(theirs, other, 1, LocalDate.of(2026, 4, 5), "DAY");
		cycle(theirs, other, 2, LocalDate.of(2026, 6, 5), "DAY");
		doneOnDay(other, 941000072L, LocalDate.of(2026, 4, 6));
		reading(other, 941000073L);
		found(941000071L, 300);

		yearShelf(me, "2026").andExpect(status().isOk())
			.andExpect(jsonPath("$.months[3].books.length()").value(1))
			.andExpect(jsonPath("$.months[3].books[0].userBookId").value(mine))
			.andExpect(jsonPath("$.months[5].books.length()").value(0))
			.andExpect(jsonPath("$.reading.length()").value(0))
			.andExpect(jsonPath("$.summary.totalFinished").value(1))
			.andExpect(jsonPath("$.summary.rereadBooks").value(0));

		verify(bookSearchClient, never()).findByItemId(941000072L);
		verify(bookSearchClient, never()).findByItemId(941000073L);
	}

	// --- 핵심: SQL 수 (Hibernate Statistics) ---

	@Test
	void 책_1권과_20권의_SQL_수가_같다_N_플러스_1_없음() throws Exception {
		Long one = member("ys-n1-one");
		Long twenty = member("ys-n1-twenty");
		doneOnDay(one, 941000101L, LocalDate.of(2026, 3, 3));
		for (int i = 0; i < 20; i++) {
			long ub = userBook(twenty, yes24Book(941000111L + i), (i < 5) ? "READING" : "DONE");
			cycle(ub, twenty, 1, LocalDate.of(2026, 1 + (i % 12), 1 + i), (i % 2 == 0) ? "DAY" : "MONTH");
			if (i < 5) {
				// 읽는 책 5권은 재독 중 (회독 2는 아직 안 끝남)
				cycle(ub, twenty, 2, null, null);
			}
		}
		given(bookSearchClient.findByItemId(anyLong())).willReturn(Optional.empty());

		Statistics statistics = entityManagerFactory.unwrap(SessionFactory.class).getStatistics();
		boolean wasEnabled = statistics.isStatisticsEnabled();
		statistics.setStatisticsEnabled(true);
		try {
			statistics.clear();
			yearShelf(one, "2026").andExpect(status().isOk())
				.andExpect(jsonPath("$.summary.totalFinished").value(1));
			long forOne = statistics.getPrepareStatementCount();

			statistics.clear();
			yearShelf(twenty, "2026").andExpect(status().isOk())
				.andExpect(jsonPath("$.summary.totalFinished").value(20))
				.andExpect(jsonPath("$.reading.length()").value(5));
			long forTwenty = statistics.getPrepareStatementCount();

			// 연간 완독 범위 1번 + 지금 읽는 책 1번
			assertThat(forOne).isEqualTo(2);
			assertThat(forTwenty).isEqualTo(forOne);
		}
		finally {
			statistics.setStatisticsEnabled(wasEnabled);
		}
	}

	// --- 호출 예산 ---

	@Test
	void 서로_다른_YES24_책이_100권을_넘으면_1월부터_12월_다음_reading_순으로_앞의_100권만_조회한다() throws Exception {
		Long me = member("ys-over-100");
		for (int i = 0; i < 100; i++) {
			// 12월 50권, 1월 50권을 섞어 넣어도 조회 순서는 1월 → 12월 → reading
			int month = (i % 2 == 0) ? 12 : 1;
			doneOnDay(me, 941001001L + i, LocalDate.of(2026, month, 1 + (i % 28)));
		}
		long[] readingBook = reading(me, 941001201L);
		given(bookSearchClient.findByItemId(anyLong())).willReturn(Optional.empty());

		yearShelf(me, "2026").andExpect(status().isOk())
			.andExpect(jsonPath("$.summary.totalFinished").value(100))
			.andExpect(jsonPath("$.months[0].books[0].bookInfoUnavailableReason").value("NOT_FOUND"))
			.andExpect(jsonPath("$.months[11].books[49].bookInfoUnavailableReason").value("NOT_FOUND"))
			.andExpect(jsonPath("$.reading[0].userBookId").value(readingBook[0]))
			.andExpect(jsonPath("$.reading[0].title").value(nullValue()))
			.andExpect(jsonPath("$.reading[0].bookInfoUnavailableReason").value("TEMPORARY"))
			.andExpect(jsonPath("$.reading[0].detailUrl").value("https://www.yes24.com/product/goods/941001201"));

		verify(bookSearchClient, never()).findByItemId(941001201L);
	}

	// --- 핵심: 달 모름(YEAR) 완독은 someday (#47) ---

	@Test
	void 삼월_MONTH_1권과_YEAR_2권이면_3월_1권_1월에는_없고_someday_2권_요약은_3권과_3월() throws Exception {
		Long me = member("ys-year-mixed");
		long[] march = doneInMonth(me, 941000201L, 2026, 3);
		long[] yearA = doneInYear(me, 941000202L, 2026);
		long[] yearB = doneInYear(me, 941000203L, 2026);
		found(941000201L, 300);
		found(941000202L, 600);
		found(941000203L, 150);

		ResultActions result = yearShelf(me, "2026").andExpect(status().isOk())
			.andExpect(jsonPath("$.months.length()").value(12))
			.andExpect(jsonPath("$.months[2].books.length()").value(1))
			.andExpect(jsonPath("$.months[2].books[0].userBookId").value(march[0]))
			// 1월 1일로 저장돼 있어도 1월 선반에는 없다
			.andExpect(jsonPath("$.months[0].books.length()").value(0))
			// someday: userBookId 순, 나머지 필드는 선반 책과 같은 모양
			.andExpect(jsonPath("$.someday.length()").value(2))
			.andExpect(jsonPath("$.someday[0].userBookId").value(yearA[0]))
			.andExpect(jsonPath("$.someday[0].cycleNo").value(1))
			.andExpect(jsonPath("$.someday[0].title").value("샘플 도서 941000202"))
			.andExpect(jsonPath("$.someday[0].color").value(color(yearA[1])))
			.andExpect(jsonPath("$.someday[0].heightLevel").value(4))
			.andExpect(jsonPath("$.someday[0].finishedAt").value("2026-01-01"))
			.andExpect(jsonPath("$.someday[0].finishedPrecision").value("YEAR"))
			.andExpect(jsonPath("$.someday[0].bookInfoUnavailableReason").value(nullValue()))
			.andExpect(jsonPath("$.someday[0].detailUrl").value("https://www.yes24.com/product/goods/941000202"))
			.andExpect(jsonPath("$.someday[1].userBookId").value(yearB[0]))
			.andExpect(jsonPath("$.someday[1].heightLevel").value(1))
			.andExpect(jsonPath("$.summary.totalFinished").value(3))
			.andExpect(jsonPath("$.summary.mostReadMonths.length()").value(1))
			.andExpect(jsonPath("$.summary.mostReadMonths[0]").value(3))
			.andExpect(jsonPath("$.summary.mostReadCount").value(1))
			.andExpect(jsonPath("$.summary.rereadBooks").value(0));
		for (int i = 0; i < 12; i++) {
			if (i != 2) {
				result.andExpect(jsonPath("$.months[" + i + "].books.length()").value(0));
			}
		}
	}

	@Test
	void YEAR만_2권이면_mostReadMonths는_빈_배열과_0이고_totalFinished는_2() throws Exception {
		Long me = member("ys-year-only");
		doneInYear(me, 941000211L, 2026);
		doneInYear(me, 941000212L, 2026);
		given(bookSearchClient.findByItemId(anyLong())).willReturn(Optional.empty());

		yearShelf(me, "2026").andExpect(status().isOk())
			.andExpect(jsonPath("$.someday.length()").value(2))
			.andExpect(jsonPath("$.months[0].books.length()").value(0))
			.andExpect(jsonPath("$.summary.totalFinished").value(2))
			.andExpect(jsonPath("$.summary.mostReadMonths.length()").value(0))
			.andExpect(jsonPath("$.summary.mostReadCount").value(0));
	}

	@Test
	void 지난해_YEAR_완독은_올해_책장에_없고_그해_책장의_someday에_있다() throws Exception {
		Long me = member("ys-year-last");
		long[] lastYear = doneInYear(me, 941000221L, 2025);
		given(bookSearchClient.findByItemId(anyLong())).willReturn(Optional.empty());

		ResultActions result = yearShelf(me, "2026").andExpect(status().isOk())
			.andExpect(jsonPath("$.someday.length()").value(0))
			.andExpect(jsonPath("$.summary.totalFinished").value(0));
		for (int i = 0; i < 12; i++) {
			result.andExpect(jsonPath("$.months[" + i + "].books.length()").value(0));
		}
		verify(bookSearchClient, never()).findByItemId(941000221L);

		yearShelf(me, "2025").andExpect(status().isOk())
			.andExpect(jsonPath("$.someday.length()").value(1))
			.andExpect(jsonPath("$.someday[0].userBookId").value(lastYear[0]))
			.andExpect(jsonPath("$.summary.totalFinished").value(1));
	}

	@Test
	void 완독이_없으면_someday는_빈_배열() throws Exception {
		Long me = member("ys-year-empty");

		yearShelf(me, "2026").andExpect(status().isOk()).andExpect(jsonPath("$.someday.length()").value(0));
	}

	@Test
	void YEAR가_섞여도_책_1권과_20권의_SQL_수가_같다() throws Exception {
		Long one = member("ys-year-n1-one");
		Long twenty = member("ys-year-n1-twenty");
		doneInYear(one, 941000231L, 2026);
		for (int i = 0; i < 20; i++) {
			long ub = userBook(twenty, yes24Book(941000241L + i), "DONE");
			if (i % 2 == 0) {
				cycle(ub, twenty, 1, LocalDate.of(2026, 1, 1), "YEAR");
			}
			else {
				cycle(ub, twenty, 1, LocalDate.of(2026, 1 + (i % 12), 1), "MONTH");
			}
		}
		given(bookSearchClient.findByItemId(anyLong())).willReturn(Optional.empty());

		Statistics statistics = entityManagerFactory.unwrap(SessionFactory.class).getStatistics();
		boolean wasEnabled = statistics.isStatisticsEnabled();
		statistics.setStatisticsEnabled(true);
		try {
			statistics.clear();
			yearShelf(one, "2026").andExpect(status().isOk()).andExpect(jsonPath("$.someday.length()").value(1));
			long forOne = statistics.getPrepareStatementCount();

			statistics.clear();
			yearShelf(twenty, "2026").andExpect(status().isOk())
				.andExpect(jsonPath("$.someday.length()").value(10))
				.andExpect(jsonPath("$.summary.totalFinished").value(20));
			long forTwenty = statistics.getPrepareStatementCount();

			assertThat(forOne).isEqualTo(2);
			assertThat(forTwenty).isEqualTo(forOne);
		}
		finally {
			statistics.setStatisticsEnabled(wasEnabled);
		}
	}

	// --- 핵심: year 검증 ---

	@Test
	void year_형식이_틀리면_400() throws Exception {
		Long me = member("ys-bad-year");
		for (String bad : new String[] { "abc", "2026-01", "2026.0", "", "99999999999" }) {
			yearShelf(me, bad).andExpect(status().isBadRequest())
				.andExpect(jsonPath("$.code").value("INVALID_REQUEST"));
		}
		mockMvc.perform(get(PATH).with(login(me)))
			.andExpect(status().isBadRequest())
			.andExpect(jsonPath("$.code").value("INVALID_REQUEST"));

		verify(bookSearchClient, never()).findByItemId(anyLong());
	}

	@Test
	void year_범위는_2000부터_2099까지() throws Exception {
		Long me = member("ys-range");
		for (String outside : new String[] { "1999", "2100", "0", "-1", "9999" }) {
			yearShelf(me, outside).andExpect(status().isBadRequest())
				.andExpect(jsonPath("$.code").value("INVALID_REQUEST"));
		}
		yearShelf(me, "2000").andExpect(status().isOk()).andExpect(jsonPath("$.year").value(2000));
		yearShelf(me, "2099").andExpect(status().isOk()).andExpect(jsonPath("$.year").value(2099));
	}

	// --- 보안 ---

	@Test
	void 로그인_없이_조회하면_401() throws Exception {
		mockMvc.perform(get(PATH).param("year", "2026"))
			.andExpect(status().isUnauthorized())
			.andExpect(jsonPath("$.code").value("UNAUTHORIZED"));

		verify(bookSearchClient, never()).findByItemId(anyLong());
	}


	// --- 점진 로딩 (#98) ---

	@Test
	void deferInfo면_캐시에_없는_책은_PENDING이고_YES24를_부르지_않으며_선반_구성은_같다() throws Exception {
		Long me = member("year-defer");
		long[] march = doneOnDay(me, 941900001L, LocalDate.of(2026, 3, 14));
		long[] now = reading(me, 941900002L);

		yearShelf(me, "2026", "true").andExpect(status().isOk())
			.andExpect(jsonPath("$.months[2].books.length()").value(1))
			.andExpect(jsonPath("$.months[2].books[0].userBookId").value(march[0]))
			.andExpect(jsonPath("$.months[2].books[0].title").isEmpty())
			.andExpect(jsonPath("$.months[2].books[0].bookInfoUnavailableReason").value("PENDING"))
			.andExpect(jsonPath("$.months[2].books[0].detailUrl").isNotEmpty())
			.andExpect(jsonPath("$.reading[0].userBookId").value(now[0]))
			.andExpect(jsonPath("$.reading[0].bookInfoUnavailableReason").value("PENDING"))
			// 요약은 DB만으로 계산하므로 도서 정보와 관계없다
			.andExpect(jsonPath("$.summary.totalFinished").value(1));

		verify(bookSearchClient, never()).findByItemId(anyLong());
	}

	@Test
	void deferInfo여도_이미_캐시에_있는_책은_정보가_있다() throws Exception {
		Long me = member("year-defer-cached");
		doneOnDay(me, 941900011L, LocalDate.of(2026, 5, 1));
		found(941900011L, 600);
		// 기본 조회(기다림)로 캐시를 채운다
		yearShelf(me, "2026").andExpect(status().isOk());

		yearShelf(me, "2026", "true").andExpect(status().isOk())
			.andExpect(jsonPath("$.months[4].books[0].title").value("샘플 도서 941900011"))
			.andExpect(jsonPath("$.months[4].books[0].bookInfoUnavailableReason").isEmpty())
			.andExpect(jsonPath("$.months[4].books[0].heightLevel").value(4));

		verify(bookSearchClient, times(1)).findByItemId(941900011L);
	}

	@Test
	void 조회_한도_100권을_넘은_책은_기본이면_TEMPORARY이고_deferInfo면_화면이_채우도록_PENDING이다() throws Exception {
		Long me = member("year-over-limit");
		// 1월에 100권 (조회 순서 앞), 12월에 1권 (101번째 → 한도 밖)
		for (int i = 1; i <= 100; i++) {
			doneOnDay(me, 941950000L + i, LocalDate.of(2026, 1, 10));
		}
		long[] december = doneOnDay(me, 941959999L, LocalDate.of(2026, 12, 1));

		yearShelf(me, "2026", "true").andExpect(status().isOk())
			.andExpect(jsonPath("$.months[11].books[0].userBookId").value(december[0]))
			.andExpect(jsonPath("$.months[11].books[0].bookInfoUnavailableReason").value("PENDING"));
		verify(bookSearchClient, never()).findByItemId(anyLong());

		// 기본(기다리는 조회)은 앞의 100권만 부르고 101번째는 "잠시 후 다시"
		given(bookSearchClient.findByItemId(anyLong())).willReturn(Optional.empty());
		yearShelf(me, "2026").andExpect(status().isOk())
			.andExpect(jsonPath("$.months[11].books[0].bookInfoUnavailableReason").value("TEMPORARY"));
		verify(bookSearchClient, never()).findByItemId(941959999L);
	}

	private ResultActions yearShelf(Long memberId, String year, String deferInfo) throws Exception {
		return mockMvc.perform(get(PATH).param("year", year).param("deferInfo", deferInfo).with(login(memberId)));
	}

}
