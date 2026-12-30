package com.bookshelf.calendar.api.me;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.matchesPattern;
import static org.hamcrest.Matchers.nullValue;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.BDDMockito.given;
import static org.mockito.Mockito.never;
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
 * GET /api/me/calendar?month=yyyy-MM: 월별 책장 캘린더 (#29).
 * 데이터는 JDBC로 직접 넣는다 (기록 API의 날짜·상태 검사와 무관하게 경계 날짜·회독을 자유롭게 만들려고).
 * BookInfoService 캐시는 컨텍스트에서 공유되므로 테스트마다 서로 다른 itemId(936xxxxxx)를 쓴다.
 * 테스트 구성(@MockitoBean BookSearchClient 하나)은 다른 API 테스트와 같게 두어 컨텍스트를 공유한다.
 * 도서 정보는 가짜 값("샘플 도서 {itemId}")만 쓰고 실제 YES24를 호출하지 않는다.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
class MyCalendarApiTest {

	private static final String PATH = "/api/me/calendar";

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
				LocalDateTime.of(2026, 10, 1, 0, 0)));
	}

	private long cycle(long userBookId, Long memberId, int cycleNo, LocalDate finishedAt) {
		return cycle(userBookId, memberId, cycleNo, finishedAt, (finishedAt == null) ? null : "DAY");
	}

	private long cycle(long userBookId, Long memberId, int cycleNo, LocalDate finishedAt, String precision) {
		Map<String, Object> values = new HashMap<>();
		values.put("user_book_id", userBookId);
		values.put("user_id", memberId);
		values.put("cycle_no", cycleNo);
		values.put("started_at", LocalDate.of(2026, 10, 1));
		values.put("finished_at", finishedAt);
		values.put("finished_precision", precision);
		return insert("reading_cycle", values);
	}

	private void log(Long memberId, long cycleId, String date) {
		log(memberId, cycleId, date, null, null);
	}

	private void log(Long memberId, long cycleId, String date, Integer startPage, Integer endPage) {
		Map<String, Object> values = new HashMap<>();
		values.put("user_id", memberId);
		values.put("cycle_id", cycleId);
		values.put("read_date", LocalDate.parse(date));
		values.put("start_page", startPage);
		values.put("end_page", endPage);
		insert("reading_log", values);
	}

	/** 읽는 중인 YES24 책 하나 (서재 항목 + 회독 1). 반환: [userBookId, cycleId, bookId] */
	private long[] readingBook(Long memberId, long itemId) {
		long bookId = yes24Book(itemId);
		long userBookId = userBook(memberId, bookId, "READING");
		long cycleId = cycle(userBookId, memberId, 1, null);
		return new long[] { userBookId, cycleId, bookId };
	}

	/** 하루 기록 없이 완독한 YES24 책 하나 (빠른 등록과 같은 모양). 반환: userBookId */
	private long finishedBook(Long memberId, long itemId, String finishedAt, String precision) {
		long userBookId = userBook(memberId, yes24Book(itemId), "DONE");
		cycle(userBookId, memberId, 1, LocalDate.parse(finishedAt), precision);
		return userBookId;
	}

	private ResultActions calendar(Long memberId, String month) throws Exception {
		return mockMvc.perform(get(PATH).param("month", month).with(login(memberId)));
	}

	private static String color(long bookId) {
		return "spine-" + (bookId % 6 + 1);
	}

	// --- 기본 모양 ---

	@Test
	void 기록이_있는_날만_나오고_날짜별_책등_수가_맞다() throws Exception {
		Long me = member("cal-basic");
		long[] a = readingBook(me, 936000001L);
		long[] b = readingBook(me, 936000002L);
		found(936000001L, 150);
		found(936000002L, 420);
		log(me, a[1], "2026-11-01");
		log(me, b[1], "2026-11-01");
		log(me, a[1], "2026-11-05");
		// 이웃 달 기록은 응답 days에 들어가지 않는다
		log(me, b[1], "2026-10-20");
		log(me, b[1], "2026-12-01");

		calendar(me, "2026-11").andExpect(status().isOk())
			.andExpect(jsonPath("$.month").value("2026-11"))
			.andExpect(jsonPath("$.days.length()").value(2))
			.andExpect(jsonPath("$.days[0].date").value("2026-11-01"))
			.andExpect(jsonPath("$.days[0].spines.length()").value(2))
			.andExpect(jsonPath("$.days[1].date").value("2026-11-05"))
			.andExpect(jsonPath("$.days[1].spines.length()").value(1))
			// 같은 날 책등은 userBookId 오름차순
			.andExpect(jsonPath("$.days[0].spines[0].userBookId").value(a[0]))
			.andExpect(jsonPath("$.days[0].spines[0].cycleNo").value(1))
			.andExpect(jsonPath("$.days[0].spines[0].title").value("샘플 도서 936000001"))
			.andExpect(jsonPath("$.days[0].spines[0].color").value(color(a[2])))
			.andExpect(jsonPath("$.days[0].spines[0].pagesRead").value(nullValue()))
			.andExpect(jsonPath("$.days[0].spines[0].heightLevel").value(1))
			.andExpect(jsonPath("$.days[0].spines[0].continuesFromPrevDay").value(false))
			.andExpect(jsonPath("$.days[0].spines[0].continuesToNextDay").value(false))
			.andExpect(jsonPath("$.days[0].spines[0].bookInfoUnavailableReason").value(nullValue()))
			.andExpect(jsonPath("$.days[0].spines[0].detailUrl")
				.value("https://www.yes24.com/product/goods/936000001"))
			.andExpect(jsonPath("$.days[0].spines[1].userBookId").value(b[0]))
			.andExpect(jsonPath("$.days[0].spines[1].heightLevel").value(3))
			.andExpect(jsonPath("$.days[1].spines[0].userBookId").value(a[0]))
			.andExpect(jsonPath("$.attribution.text").value("도서 정보 제공: 예스24"))
			.andExpect(jsonPath("$.attribution.url").value("https://www.yes24.com"));
	}

	@Test
	void 기록이_없는_달은_빈_days와_출처() throws Exception {
		Long me = member("cal-empty");

		calendar(me, "2026-11").andExpect(status().isOk())
			.andExpect(jsonPath("$.month").value("2026-11"))
			.andExpect(jsonPath("$.days.length()").value(0))
			.andExpect(jsonPath("$.finishedBooks.length()").value(0))
			.andExpect(jsonPath("$.attribution.text").value("도서 정보 제공: 예스24"));

		verify(bookSearchClient, never()).findByItemId(anyLong());
	}

	@Test
	void 같은_책은_날짜가_달라도_같은_색이고_색은_spine_1에서_6() throws Exception {
		Long me = member("cal-color");
		long[] a = readingBook(me, 936000011L);
		found(936000011L, 100);
		log(me, a[1], "2026-11-02");
		log(me, a[1], "2026-11-20");

		calendar(me, "2026-11").andExpect(status().isOk())
			.andExpect(jsonPath("$.days[0].spines[0].color").value(color(a[2])))
			.andExpect(jsonPath("$.days[1].spines[0].color").value(color(a[2])))
			.andExpect(jsonPath("$.days[0].spines[0].color").value(matchesPattern("spine-[1-6]")));
	}

	// --- 이어 읽기 (달 경계 포함) ---

	@Test
	void 전월_마지막_날과_이어지면_1일의_continuesFromPrevDay가_true() throws Exception {
		Long me = member("cal-prev");
		long[] a = readingBook(me, 936000021L);
		found(936000021L, 300);
		log(me, a[1], "2026-10-31");
		log(me, a[1], "2026-11-01");
		// 하루 띄운 기록은 이어지지 않는다
		log(me, a[1], "2026-11-03");

		calendar(me, "2026-11").andExpect(status().isOk())
			.andExpect(jsonPath("$.days.length()").value(2))
			.andExpect(jsonPath("$.days[0].date").value("2026-11-01"))
			.andExpect(jsonPath("$.days[0].spines[0].continuesFromPrevDay").value(true))
			.andExpect(jsonPath("$.days[0].spines[0].continuesToNextDay").value(false))
			.andExpect(jsonPath("$.days[1].date").value("2026-11-03"))
			.andExpect(jsonPath("$.days[1].spines[0].continuesFromPrevDay").value(false))
			.andExpect(jsonPath("$.days[1].spines[0].continuesToNextDay").value(false));
	}

	@Test
	void 다음_달_첫날과_이어지면_말일의_continuesToNextDay가_true() throws Exception {
		Long me = member("cal-next");
		long[] a = readingBook(me, 936000031L);
		found(936000031L, 300);
		log(me, a[1], "2026-11-29");
		log(me, a[1], "2026-11-30");
		log(me, a[1], "2026-12-01");

		calendar(me, "2026-11").andExpect(status().isOk())
			.andExpect(jsonPath("$.days.length()").value(2))
			.andExpect(jsonPath("$.days[0].spines[0].continuesFromPrevDay").value(false))
			.andExpect(jsonPath("$.days[0].spines[0].continuesToNextDay").value(true))
			.andExpect(jsonPath("$.days[1].date").value("2026-11-30"))
			.andExpect(jsonPath("$.days[1].spines[0].continuesFromPrevDay").value(true))
			.andExpect(jsonPath("$.days[1].spines[0].continuesToNextDay").value(true));
	}

	@Test
	void 다른_책이_전날에_있어도_이어지지_않는다() throws Exception {
		Long me = member("cal-other-book");
		long[] a = readingBook(me, 936000041L);
		long[] b = readingBook(me, 936000042L);
		found(936000041L, 300);
		found(936000042L, 300);
		log(me, a[1], "2026-11-10");
		log(me, b[1], "2026-11-11");

		calendar(me, "2026-11").andExpect(status().isOk())
			.andExpect(jsonPath("$.days[0].spines[0].continuesToNextDay").value(false))
			.andExpect(jsonPath("$.days[1].spines[0].continuesFromPrevDay").value(false));
	}

	// --- 쪽수 ---

	@Test
	void 쪽수가_있으면_pagesRead는_양끝_포함_없으면_null() throws Exception {
		Long me = member("cal-pages");
		long[] a = readingBook(me, 936000051L);
		found(936000051L, 300);
		log(me, a[1], "2026-11-01", 10, 29);
		log(me, a[1], "2026-11-03", 30, null);
		log(me, a[1], "2026-11-05");
		log(me, a[1], "2026-11-07", 5, 5);

		calendar(me, "2026-11").andExpect(status().isOk())
			.andExpect(jsonPath("$.days[0].spines[0].pagesRead").value(20))
			.andExpect(jsonPath("$.days[1].spines[0].pagesRead").value(nullValue()))
			.andExpect(jsonPath("$.days[2].spines[0].pagesRead").value(nullValue()))
			.andExpect(jsonPath("$.days[3].spines[0].pagesRead").value(1));
	}

	// --- 기록 수정용 값 (#73) ---

	/** 쪽수·메모를 넣은 기록. 반환: 기록 id */
	private long logWithMemo(Long memberId, long cycleId, String date, Integer startPage, Integer endPage,
			String memo) {
		Map<String, Object> values = new HashMap<>();
		values.put("user_id", memberId);
		values.put("cycle_id", cycleId);
		values.put("read_date", LocalDate.parse(date));
		values.put("start_page", startPage);
		values.put("end_page", endPage);
		values.put("memo", memo);
		return insert("reading_log", values);
	}

	@Test
	void 책등마다_기록_id와_시작_끝_쪽과_메모가_있고_없으면_null() throws Exception {
		Long me = member("cal-edit-fields");
		long[] a = readingBook(me, 936000056L);
		found(936000056L, 300);
		long filled = logWithMemo(me, a[1], "2026-11-01", 10, 29, "밑줄 친 문장");
		long empty = logWithMemo(me, a[1], "2026-11-02", null, null, null);

		calendar(me, "2026-11").andExpect(status().isOk())
			.andExpect(jsonPath("$.days[0].spines[0].logId").value(filled))
			.andExpect(jsonPath("$.days[0].spines[0].startPage").value(10))
			.andExpect(jsonPath("$.days[0].spines[0].endPage").value(29))
			.andExpect(jsonPath("$.days[0].spines[0].memo").value("밑줄 친 문장"))
			.andExpect(jsonPath("$.days[0].spines[0].pagesRead").value(20))
			.andExpect(jsonPath("$.days[1].spines[0].logId").value(empty))
			.andExpect(jsonPath("$.days[1].spines[0].startPage").value(nullValue()))
			.andExpect(jsonPath("$.days[1].spines[0].endPage").value(nullValue()))
			.andExpect(jsonPath("$.days[1].spines[0].memo").value(nullValue()));
	}

	// --- 회독 ---

	@Test
	void 재독한_책은_회독_2의_기록이_cycleNo_2이고_회독_1의_기록은_cycleNo_1() throws Exception {
		Long me = member("cal-reread");
		long bookId = yes24Book(936000061L);
		long ub = userBook(me, bookId, "READING");
		long first = cycle(ub, me, 1, LocalDate.of(2026, 11, 10));
		long second = cycle(ub, me, 2, null);
		found(936000061L, 300);
		log(me, first, "2026-11-03");
		log(me, second, "2026-11-20");

		calendar(me, "2026-11").andExpect(status().isOk())
			.andExpect(jsonPath("$.days.length()").value(2))
			.andExpect(jsonPath("$.days[0].spines[0].userBookId").value(ub))
			.andExpect(jsonPath("$.days[0].spines[0].cycleNo").value(1))
			.andExpect(jsonPath("$.days[1].spines[0].userBookId").value(ub))
			.andExpect(jsonPath("$.days[1].spines[0].cycleNo").value(2));
	}

	@Test
	void 같은_날_두_회독의_기록은_책등_2개이고_이어_읽기는_회독_안에서만() throws Exception {
		Long me = member("cal-same-day");
		long bookId = yes24Book(936000071L);
		long ub = userBook(me, bookId, "READING");
		long first = cycle(ub, me, 1, LocalDate.of(2026, 11, 10));
		long second = cycle(ub, me, 2, null);
		found(936000071L, 300);
		// 회독 1: 11/9~11/10 (완독일), 회독 2: 완독일과 같은 날 11/10부터 11/11
		log(me, first, "2026-11-09");
		log(me, first, "2026-11-10");
		log(me, second, "2026-11-10");
		log(me, second, "2026-11-11");

		calendar(me, "2026-11").andExpect(status().isOk())
			.andExpect(jsonPath("$.days.length()").value(3))
			.andExpect(jsonPath("$.days[0].spines[0].cycleNo").value(1))
			.andExpect(jsonPath("$.days[0].spines[0].continuesToNextDay").value(true))
			.andExpect(jsonPath("$.days[1].date").value("2026-11-10"))
			.andExpect(jsonPath("$.days[1].spines.length()").value(2))
			// 같은 서재 항목이면 cycleNo 오름차순
			.andExpect(jsonPath("$.days[1].spines[0].cycleNo").value(1))
			.andExpect(jsonPath("$.days[1].spines[0].continuesFromPrevDay").value(true))
			.andExpect(jsonPath("$.days[1].spines[0].continuesToNextDay").value(false))
			.andExpect(jsonPath("$.days[1].spines[1].cycleNo").value(2))
			.andExpect(jsonPath("$.days[1].spines[1].continuesFromPrevDay").value(false))
			.andExpect(jsonPath("$.days[1].spines[1].continuesToNextDay").value(true))
			.andExpect(jsonPath("$.days[2].spines[0].cycleNo").value(2))
			.andExpect(jsonPath("$.days[2].spines[0].continuesFromPrevDay").value(true));
	}

	// --- 책 정보 조회 실패 ---

	@Test
	void 책_정보_조회가_실패해도_200이고_title만_null_기록은_그대로() throws Exception {
		Long me = member("cal-fail");
		long[] down = readingBook(me, 936000081L);
		long[] limited = readingBook(me, 936000082L);
		long[] missing = readingBook(me, 936000083L);
		given(bookSearchClient.findByItemId(936000081L)).willThrow(new BookSearchUnavailableException());
		given(bookSearchClient.findByItemId(936000082L))
			.willThrow(new BookSearchRateLimitException(RateLimitScope.PER_SECOND));
		given(bookSearchClient.findByItemId(936000083L)).willReturn(Optional.empty());
		log(me, down[1], "2026-11-01", 1, 30);
		log(me, down[1], "2026-11-02");
		log(me, limited[1], "2026-11-01");
		log(me, missing[1], "2026-11-01");

		calendar(me, "2026-11").andExpect(status().isOk())
			.andExpect(jsonPath("$.days.length()").value(2))
			.andExpect(jsonPath("$.days[0].spines.length()").value(3))
			// 장애: 기록(쪽수·회독·이어 읽기)은 그대로, 책 정보 자리만 비움
			.andExpect(jsonPath("$.days[0].spines[0].userBookId").value(down[0]))
			.andExpect(jsonPath("$.days[0].spines[0].title").value(nullValue()))
			.andExpect(jsonPath("$.days[0].spines[0].bookInfoUnavailableReason").value("TEMPORARY"))
			.andExpect(jsonPath("$.days[0].spines[0].heightLevel").value(2))
			.andExpect(jsonPath("$.days[0].spines[0].pagesRead").value(30))
			.andExpect(jsonPath("$.days[0].spines[0].cycleNo").value(1))
			.andExpect(jsonPath("$.days[0].spines[0].color").value(color(down[2])))
			.andExpect(jsonPath("$.days[0].spines[0].continuesToNextDay").value(true))
			// 상품 상세 링크는 DB의 itemId로 만들어 조회 실패와 관계없이 있다
			.andExpect(jsonPath("$.days[0].spines[0].detailUrl")
				.value("https://www.yes24.com/product/goods/936000081"))
			// 한도 초과
			.andExpect(jsonPath("$.days[0].spines[1].title").value(nullValue()))
			.andExpect(jsonPath("$.days[0].spines[1].bookInfoUnavailableReason").value("TEMPORARY"))
			// 상품 없음
			.andExpect(jsonPath("$.days[0].spines[2].title").value(nullValue()))
			.andExpect(jsonPath("$.days[0].spines[2].bookInfoUnavailableReason").value("NOT_FOUND"))
			.andExpect(jsonPath("$.days[0].spines[2].heightLevel").value(2))
			.andExpect(jsonPath("$.days[1].spines[0].title").value(nullValue()))
			.andExpect(jsonPath("$.days[1].spines[0].continuesFromPrevDay").value(true));
	}

	@Test
	void 쪽수가_없는_책은_heightLevel_2() throws Exception {
		Long me = member("cal-nopages");
		long[] a = readingBook(me, 936000091L);
		found(936000091L, null);
		log(me, a[1], "2026-11-01");

		calendar(me, "2026-11").andExpect(status().isOk())
			.andExpect(jsonPath("$.days[0].spines[0].title").value("샘플 도서 936000091"))
			.andExpect(jsonPath("$.days[0].spines[0].heightLevel").value(2))
			.andExpect(jsonPath("$.days[0].spines[0].bookInfoUnavailableReason").value(nullValue()));
	}

	// --- 책등 이미지 (#79) ---

	@Test
	void 책등_이미지_주소는_도서_정보가_있을_때만_응답에_담고_조회_실패와_CUSTOM은_null() throws Exception {
		Long me = member("cal-spine");
		long[] ok = readingBook(me, 936000301L);
		long[] missing = readingBook(me, 936000302L);
		long customBookId = customBook(me, 300);
		long customUb = userBook(me, customBookId, "READING");
		long customCycle = cycle(customUb, me, 1, null);
		found(936000301L, 150);
		given(bookSearchClient.findByItemId(936000302L)).willReturn(Optional.empty());
		log(me, ok[1], "2026-11-03");
		log(me, missing[1], "2026-11-03");
		log(me, customCycle, "2026-11-03");

		calendar(me, "2026-11").andExpect(status().isOk())
			.andExpect(jsonPath("$.days[0].spines.length()").value(3))
			.andExpect(jsonPath("$.days[0].spines[0].userBookId").value(ok[0]))
			.andExpect(jsonPath("$.days[0].spines[0].spineUrl")
				.value("https://image.yes24.com/goods/936000301/SIDE/L"))
			.andExpect(jsonPath("$.days[0].spines[0].coverUrl").value("https://image.yes24.com/goods/936000301/L"))
			.andExpect(jsonPath("$.days[0].spines[1].userBookId").value(missing[0]))
			.andExpect(jsonPath("$.days[0].spines[1].spineUrl").value(nullValue()))
			.andExpect(jsonPath("$.days[0].spines[1].coverUrl").value(nullValue()))
			.andExpect(jsonPath("$.days[0].spines[2].userBookId").value(customUb))
			.andExpect(jsonPath("$.days[0].spines[2].spineUrl").value(nullValue()))
			.andExpect(jsonPath("$.days[0].spines[2].coverUrl").value(nullValue()));
	}

	// --- CUSTOM 책 ---

	@Test
	void 직접_등록한_책은_YES24를_부르지_않고_DB의_제목과_쪽수를_쓴다() throws Exception {
		Long me = member("cal-custom");
		long bookId = customBook(me, 400);
		long ub = userBook(me, bookId, "READING");
		long cycleId = cycle(ub, me, 1, null);
		long noPagesBook = customBook(me, null);
		long ub2 = userBook(me, noPagesBook, "READING");
		long cycleId2 = cycle(ub2, me, 1, null);
		log(me, cycleId, "2026-11-01");
		log(me, cycleId2, "2026-11-01");

		calendar(me, "2026-11").andExpect(status().isOk())
			.andExpect(jsonPath("$.days[0].spines[0].userBookId").value(ub))
			.andExpect(jsonPath("$.days[0].spines[0].title").value("직접 입력한 책"))
			.andExpect(jsonPath("$.days[0].spines[0].heightLevel").value(3))
			.andExpect(jsonPath("$.days[0].spines[0].color").value(color(bookId)))
			.andExpect(jsonPath("$.days[0].spines[0].bookInfoUnavailableReason").value(nullValue()))
			.andExpect(jsonPath("$.days[0].spines[0].detailUrl").value(nullValue()))
			.andExpect(jsonPath("$.days[0].spines[1].heightLevel").value(2));

		verify(bookSearchClient, never()).findByItemId(anyLong());
	}

	// --- 이달에 완독한 책 (#157) ---

	@Test
	void 하루_기록_없이_그_달에_완독한_책은_날짜에_꽂지_않고_finishedBooks에_DAY_먼저_MONTH_나중() throws Exception {
		Long me = member("cal-fin-basic");
		long month = finishedBook(me, 936002001L, "2026-03-01", "MONTH");
		long lastDay = finishedBook(me, 936002002L, "2026-03-31", "DAY");
		long firstDay = finishedBook(me, 936002003L, "2026-03-01", "DAY");
		finishedBook(me, 936002004L, "2026-02-28", "DAY");
		finishedBook(me, 936002005L, "2026-04-01", "MONTH");
		found(936002001L, 150);
		found(936002002L, 420);
		found(936002003L, 300);

		calendar(me, "2026-03").andExpect(status().isOk())
			.andExpect(jsonPath("$.days.length()").value(0))
			.andExpect(jsonPath("$.finishedBooks.length()").value(3))
			.andExpect(jsonPath("$.finishedBooks[0].userBookId").value(firstDay))
			.andExpect(jsonPath("$.finishedBooks[1].userBookId").value(lastDay))
			.andExpect(jsonPath("$.finishedBooks[1].finishedAt").value("2026-03-31"))
			.andExpect(jsonPath("$.finishedBooks[1].finishedPrecision").value("DAY"))
			.andExpect(jsonPath("$.finishedBooks[2].userBookId").value(month))
			.andExpect(jsonPath("$.finishedBooks[2].finishedPrecision").value("MONTH"))
			.andExpect(jsonPath("$.finishedBooks[2].title").value("샘플 도서 936002001"))
			.andExpect(jsonPath("$.finishedBooks[2].spineUrl")
				.value("https://image.yes24.com/goods/936002001/SIDE/L"))
			.andExpect(jsonPath("$.finishedBooks[2].detailUrl")
				.value("https://www.yes24.com/product/goods/936002001"));

		// 이웃 달에 완독한 책은 조회하지도 않는다
		verify(bookSearchClient, never()).findByItemId(936002004L);
		verify(bookSearchClient, never()).findByItemId(936002005L);
	}

	@Test
	void 달을_모르는_완독_YEAR는_1월에도_나오지_않는다() throws Exception {
		Long me = member("cal-fin-year");
		finishedBook(me, 936002011L, "2026-01-01", "YEAR");
		long january = finishedBook(me, 936002012L, "2026-01-01", "MONTH");
		given(bookSearchClient.findByItemId(anyLong())).willReturn(Optional.empty());

		calendar(me, "2026-01").andExpect(status().isOk())
			.andExpect(jsonPath("$.days.length()").value(0))
			.andExpect(jsonPath("$.finishedBooks.length()").value(1))
			.andExpect(jsonPath("$.finishedBooks[0].userBookId").value(january));

		verify(bookSearchClient, never()).findByItemId(936002011L);
	}

	@Test
	void 그_달_하루_기록이_있는_책은_finishedBooks에_다시_나오지_않는다() throws Exception {
		Long me = member("cal-fin-logged");
		// 3월에 읽고 3월에 완독
		long logged = userBook(me, yes24Book(936002021L), "DONE");
		log(me, cycle(logged, me, 1, LocalDate.of(2026, 3, 20)), "2026-03-19");
		// 3월에 완독으로 등록하고, 같은 달에 다시 읽기 시작해 기록이 있음 (다른 회독)
		long rereading = userBook(me, yes24Book(936002022L), "READING");
		cycle(rereading, me, 1, LocalDate.of(2026, 3, 1), "MONTH");
		log(me, cycle(rereading, me, 2, null), "2026-03-25");
		// 2월에만 기록이 있고 3월에 완독: 3월 날짜에는 없으므로 보여 준다
		long lastMonth = userBook(me, yes24Book(936002023L), "DONE");
		log(me, cycle(lastMonth, me, 1, LocalDate.of(2026, 3, 2)), "2026-02-28");
		given(bookSearchClient.findByItemId(anyLong())).willReturn(Optional.empty());

		calendar(me, "2026-03").andExpect(status().isOk())
			.andExpect(jsonPath("$.days.length()").value(2))
			.andExpect(jsonPath("$.days[0].spines[0].userBookId").value(logged))
			.andExpect(jsonPath("$.days[1].spines[0].userBookId").value(rereading))
			.andExpect(jsonPath("$.finishedBooks.length()").value(1))
			.andExpect(jsonPath("$.finishedBooks[0].userBookId").value(lastMonth));
	}

	@Test
	void 같은_달에_두_번_완독한_책은_마지막_회독_하나만() throws Exception {
		Long me = member("cal-fin-twice");
		long twice = userBook(me, yes24Book(936002031L), "DONE");
		cycle(twice, me, 1, LocalDate.of(2026, 3, 5));
		cycle(twice, me, 2, LocalDate.of(2026, 3, 1), "MONTH");
		given(bookSearchClient.findByItemId(anyLong())).willReturn(Optional.empty());

		calendar(me, "2026-03").andExpect(status().isOk())
			.andExpect(jsonPath("$.finishedBooks.length()").value(1))
			.andExpect(jsonPath("$.finishedBooks[0].cycleNo").value(2));
	}

	@Test
	void 다른_사용자가_완독한_책은_finishedBooks에_섞이지_않는다() throws Exception {
		Long me = member("cal-fin-me");
		Long other = member("cal-fin-other");
		long shared = yes24Book(936002041L);
		long mine = userBook(me, shared, "DONE");
		cycle(mine, me, 1, LocalDate.of(2026, 3, 1), "MONTH");
		cycle(userBook(other, shared, "DONE"), other, 1, LocalDate.of(2026, 3, 1), "MONTH");
		finishedBook(other, 936002042L, "2026-03-10", "DAY");
		found(936002041L, 300);

		calendar(me, "2026-03").andExpect(status().isOk())
			.andExpect(jsonPath("$.finishedBooks.length()").value(1))
			.andExpect(jsonPath("$.finishedBooks[0].userBookId").value(mine));

		verify(bookSearchClient, never()).findByItemId(936002042L);
	}

	@Test
	void 이달에_완독한_책의_정보_조회가_실패해도_책은_그대로_나온다() throws Exception {
		Long me = member("cal-fin-fail");
		long down = finishedBook(me, 936002051L, "2026-03-01", "MONTH");
		long missing = finishedBook(me, 936002052L, "2026-03-01", "MONTH");
		given(bookSearchClient.findByItemId(936002051L)).willThrow(new BookSearchUnavailableException());
		given(bookSearchClient.findByItemId(936002052L)).willReturn(Optional.empty());

		calendar(me, "2026-03").andExpect(status().isOk())
			.andExpect(jsonPath("$.finishedBooks.length()").value(2))
			.andExpect(jsonPath("$.finishedBooks[0].userBookId").value(down))
			.andExpect(jsonPath("$.finishedBooks[0].title").value(nullValue()))
			.andExpect(jsonPath("$.finishedBooks[0].spineUrl").value(nullValue()))
			.andExpect(jsonPath("$.finishedBooks[0].bookInfoUnavailableReason").value("TEMPORARY"))
			.andExpect(jsonPath("$.finishedBooks[0].detailUrl")
				.value("https://www.yes24.com/product/goods/936002051"))
			.andExpect(jsonPath("$.finishedBooks[1].userBookId").value(missing))
			.andExpect(jsonPath("$.finishedBooks[1].bookInfoUnavailableReason").value("NOT_FOUND"));
	}

	// --- 소유권 ---

	@Test
	void 다른_사용자의_기록은_섞이지_않는다() throws Exception {
		Long me = member("cal-me");
		Long other = member("cal-other");
		long sharedBook = yes24Book(936000101L);
		long mine = userBook(me, sharedBook, "READING");
		long myCycle = cycle(mine, me, 1, null);
		// 같은 책(book 행 공유)을 다른 사용자도 같은 날 읽음 + 다른 사용자만 가진 책
		long theirs = userBook(other, sharedBook, "READING");
		long theirCycle = cycle(theirs, other, 1, null);
		long[] onlyTheirs = readingBook(other, 936000102L);
		found(936000101L, 300);
		log(me, myCycle, "2026-11-01");
		log(other, theirCycle, "2026-11-01");
		log(other, theirCycle, "2026-11-02");
		log(other, onlyTheirs[1], "2026-11-01");
		log(other, onlyTheirs[1], "2026-11-03");

		calendar(me, "2026-11").andExpect(status().isOk())
			.andExpect(jsonPath("$.days.length()").value(1))
			.andExpect(jsonPath("$.days[0].spines.length()").value(1))
			.andExpect(jsonPath("$.days[0].spines[0].userBookId").value(mine))
			// 다른 사용자가 11/2에 읽었어도 내 이어 읽기에는 영향 없음
			.andExpect(jsonPath("$.days[0].spines[0].continuesToNextDay").value(false));

		verify(bookSearchClient, never()).findByItemId(936000102L);
	}

	// --- SQL 수 (Hibernate Statistics) ---

	@Test
	void 책_1권과_10권의_SQL_수가_같다_N_플러스_1_없음() throws Exception {
		Long one = member("cal-n1-one");
		Long ten = member("cal-n1-ten");
		long[] single = readingBook(one, 936000201L);
		log(one, single[1], "2026-11-01");
		log(one, single[1], "2026-11-02");
		for (int i = 0; i < 10; i++) {
			long bookId = yes24Book(936000211L + i);
			long ub = userBook(ten, bookId, "READING");
			long first = cycle(ub, ten, 1, LocalDate.of(2026, 11, 5));
			long second = cycle(ub, ten, 2, null);
			log(ten, first, "2026-10-31");
			log(ten, first, "2026-11-01");
			log(ten, first, "2026-11-05", 1, 20);
			log(ten, second, "2026-11-" + (10 + i));
			log(ten, second, "2026-12-01");
		}
		given(bookSearchClient.findByItemId(anyLong())).willReturn(Optional.empty());

		Statistics statistics = entityManagerFactory.unwrap(SessionFactory.class).getStatistics();
		boolean wasEnabled = statistics.isStatisticsEnabled();
		statistics.setStatisticsEnabled(true);
		try {
			statistics.clear();
			calendar(one, "2026-11").andExpect(status().isOk()).andExpect(jsonPath("$.days.length()").value(2));
			long forOne = statistics.getPrepareStatementCount();

			statistics.clear();
			calendar(ten, "2026-11").andExpect(status().isOk())
				.andExpect(jsonPath("$.days.length()").value(12))
				.andExpect(jsonPath("$.days[0].spines.length()").value(10));
			long forTen = statistics.getPrepareStatementCount();

			// 하루 기록 1번 + 그 달 완독 1번 (#157)
			assertThat(forOne).isEqualTo(2);
			assertThat(forTen).isEqualTo(forOne);
		}
		finally {
			statistics.setStatisticsEnabled(wasEnabled);
		}
	}

	// --- 호출 예산 ---

	@Test
	void 서로_다른_YES24_책이_100권을_넘으면_앞의_100권만_조회하고_나머지는_TEMPORARY() throws Exception {
		Long me = member("cal-over-100");
		long lastUserBook = 0;
		for (int i = 0; i < 101; i++) {
			long[] b = readingBook(me, 936001001L + i);
			log(me, b[1], "2026-11-01");
			lastUserBook = b[0];
		}
		given(bookSearchClient.findByItemId(anyLong())).willReturn(Optional.empty());

		calendar(me, "2026-11").andExpect(status().isOk())
			.andExpect(jsonPath("$.days[0].spines.length()").value(101))
			.andExpect(jsonPath("$.days[0].spines[0].bookInfoUnavailableReason").value("NOT_FOUND"))
			.andExpect(jsonPath("$.days[0].spines[99].bookInfoUnavailableReason").value("NOT_FOUND"))
			.andExpect(jsonPath("$.days[0].spines[100].userBookId").value(lastUserBook))
			.andExpect(jsonPath("$.days[0].spines[100].title").value(nullValue()))
			.andExpect(jsonPath("$.days[0].spines[100].bookInfoUnavailableReason").value("TEMPORARY"));

		verify(bookSearchClient, never()).findByItemId(936001101L);
	}

	@Test
	void 하루_기록의_책과_완독한_책을_합쳐_100권까지만_조회하고_하루_기록의_책이_먼저() throws Exception {
		Long me = member("cal-fin-over-100");
		// 완독한 책을 먼저 만들어 userBookId가 더 작아도 조회는 하루 기록의 책이 먼저다
		finishedBook(me, 936003001L, "2026-03-01", "MONTH");
		finishedBook(me, 936003002L, "2026-03-01", "MONTH");
		for (int i = 0; i < 99; i++) {
			log(me, readingBook(me, 936003101L + i)[1], "2026-03-01");
		}
		given(bookSearchClient.findByItemId(anyLong())).willReturn(Optional.empty());

		calendar(me, "2026-03").andExpect(status().isOk())
			.andExpect(jsonPath("$.days[0].spines[98].bookInfoUnavailableReason").value("NOT_FOUND"))
			.andExpect(jsonPath("$.finishedBooks.length()").value(2))
			.andExpect(jsonPath("$.finishedBooks[0].bookInfoUnavailableReason").value("NOT_FOUND"))
			.andExpect(jsonPath("$.finishedBooks[1].bookInfoUnavailableReason").value("TEMPORARY"));

		verify(bookSearchClient, never()).findByItemId(936003002L);
	}

	// --- month 검증 ---

	@Test
	void month_형식이_틀리면_400() throws Exception {
		Long me = member("cal-bad-month");
		for (String bad : new String[] { "2026-13", "abc", "2026-1", "2026-11-01", "" }) {
			calendar(me, bad).andExpect(status().isBadRequest())
				.andExpect(jsonPath("$.code").value("INVALID_REQUEST"));
		}
		mockMvc.perform(get(PATH).with(login(me)))
			.andExpect(status().isBadRequest())
			.andExpect(jsonPath("$.code").value("INVALID_REQUEST"));

		verify(bookSearchClient, never()).findByItemId(anyLong());
	}

	@Test
	void month_범위는_2000_01부터_2099_12까지() throws Exception {
		Long me = member("cal-range");
		for (String outside : new String[] { "1999-12", "2100-01", "0000-01", "9999-12" }) {
			calendar(me, outside).andExpect(status().isBadRequest())
				.andExpect(jsonPath("$.code").value("INVALID_REQUEST"));
		}
		calendar(me, "2000-01").andExpect(status().isOk()).andExpect(jsonPath("$.month").value("2000-01"));
		calendar(me, "2099-12").andExpect(status().isOk()).andExpect(jsonPath("$.month").value("2099-12"));
	}

	// --- 보안 ---

	@Test
	void 로그인_없이_조회하면_401() throws Exception {
		mockMvc.perform(get(PATH).param("month", "2026-11"))
			.andExpect(status().isUnauthorized())
			.andExpect(jsonPath("$.code").value("UNAUTHORIZED"));

		verify(bookSearchClient, never()).findByItemId(anyLong());
	}

}
