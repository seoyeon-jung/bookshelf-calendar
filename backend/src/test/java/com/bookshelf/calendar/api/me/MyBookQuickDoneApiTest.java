package com.bookshelf.calendar.api.me;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.nullValue;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.BDDMockito.given;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.oauth2Login;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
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
import jakarta.servlet.http.Cookie;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.Year;
import java.time.YearMonth;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.simple.SimpleJdbcInsert;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.RequestPostProcessor;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.json.JsonMapper;

/**
 * POST /api/me/books/quick-done: 올해 읽은 책 빠른 등록 (기획서 4.8, #37). 완독 월(MONTH) 또는 완독일(DAY)로 DONE + 회독 1을 만든다.
 * 외부 API는 @MockitoBean BookSearchClient가 대신한다 (실제 YES24 호출 없음). BookInfoService 캐시가 컨텍스트에서 공유되므로
 * 테스트마다 서로 다른 itemId(937xxxxxx)를 쓴다. "오늘"은 Clock 빈(KST)으로 정한다.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
class MyBookQuickDoneApiTest {

	private static final String PATH = "/api/me/books/quick-done";
	private static final String CSRF_COOKIE = "XSRF-TOKEN";
	private static final String CSRF_HEADER = "X-XSRF-TOKEN";
	private static final List<String> TABLES = List.of("users", "book", "user_book", "reading_cycle", "reading_log");

	@Autowired
	MockMvc mockMvc;

	@Autowired
	MemberRepository memberRepository;

	@Autowired
	JdbcTemplate jdbcTemplate;

	@Autowired
	JsonMapper jsonMapper;

	@Autowired
	Clock clock;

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

	private static BookSummary book(long itemId, String isbn13) {
		return new BookSummary(itemId, isbn13, "샘플 도서 " + itemId, "샘플 부제", "테스트 저자", "테스트출판사",
				LocalDate.of(2026, 1, 1), 150, 130, 200, 15, "국내도서-소설", "https://image.yes24.com/goods/" + itemId + "/L",
				"https://image.yes24.com/goods/" + itemId + "/SIDE/L", "https://www.yes24.com/product/goods/" + itemId);
	}

	private void stubBook(long itemId) {
		given(bookSearchClient.findByItemId(itemId))
			.willReturn(Optional.of(book(itemId, "978" + String.format("%010d", itemId))));
	}

	private Cookie csrfCookie(Long memberId) throws Exception {
		Cookie xsrf = mockMvc.perform(get("/api/me").with(login(memberId)))
			.andExpect(status().isOk())
			.andReturn()
			.getResponse()
			.getCookie(CSRF_COOKIE);
		assertThat(xsrf).isNotNull();
		return xsrf;
	}

	private ResultActions postJson(Long memberId, String path, String json) throws Exception {
		Cookie xsrf = csrfCookie(memberId);
		return mockMvc.perform(post(path).with(login(memberId))
			.cookie(xsrf)
			.header(CSRF_HEADER, xsrf.getValue())
			.contentType(MediaType.APPLICATION_JSON)
			.content(json));
	}

	/** 로그인 + CSRF를 갖춘 빠른 등록 */
	private ResultActions quickDone(Long memberId, String json) throws Exception {
		return postJson(memberId, PATH, json);
	}

	private ResultActions reread(Long memberId, long userBookId) throws Exception {
		Cookie xsrf = csrfCookie(memberId);
		return mockMvc.perform(post("/api/me/books/" + userBookId + "/reread").with(login(memberId))
			.cookie(xsrf)
			.header(CSRF_HEADER, xsrf.getValue()));
	}

	private ResultActions log(Long memberId, long userBookId, LocalDate readDate) throws Exception {
		return postJson(memberId, "/api/me/logs",
				"{\"userBookId\":" + userBookId + ",\"readDate\":\"" + readDate + "\"}");
	}

	private long insert(String table, Map<String, Object> values) {
		return new SimpleJdbcInsert(jdbcTemplate).withTableName(table)
			.usingGeneratedKeyColumns("id")
			.executeAndReturnKey(values)
			.longValue();
	}

	private long userBook(Long memberId, long itemId, String status) {
		long bookId = insert("book", Map.of("source", "YES24", "isbn13", "978" + String.format("%010d", itemId),
				"yes24_item_id", itemId, "created_at", LocalDateTime.of(2026, 1, 1, 0, 0)));
		return insert("user_book", Map.of("user_id", memberId, "book_id", bookId, "status", status, "created_at",
				LocalDateTime.of(2026, 11, 1, 0, 0)));
	}

	private void cycle(long userBookId, Long memberId, LocalDate startedAt, LocalDate finishedAt, String precision) {
		Map<String, Object> values = new HashMap<>();
		values.put("user_book_id", userBookId);
		values.put("user_id", memberId);
		values.put("cycle_no", 1);
		values.put("started_at", startedAt);
		values.put("finished_at", finishedAt);
		values.put("finished_precision", precision);
		insert("reading_cycle", values);
	}

	private LocalDate today() {
		return LocalDate.now(clock);
	}

	private Map<String, Object> onlyCycle(long userBookId) {
		return jdbcTemplate.queryForMap("SELECT * FROM reading_cycle WHERE user_book_id = ?", userBookId);
	}

	private List<Map<String, Object>> cycles(long userBookId) {
		return jdbcTemplate.queryForList("SELECT * FROM reading_cycle WHERE user_book_id = ? ORDER BY cycle_no",
				userBookId);
	}

	private String statusOf(long userBookId) {
		return jdbcTemplate.queryForObject("SELECT status FROM user_book WHERE id = ?", String.class, userBookId);
	}

	private long userBookIdOf(String responseBody) {
		Map<String, Object> json = jsonMapper.readValue(responseBody, new TypeReference<>() {
		});
		return ((Number) json.get("userBookId")).longValue();
	}

	private Map<String, Integer> rowCounts() {
		Map<String, Integer> counts = new HashMap<>();
		for (String table : TABLES) {
			counts.put(table, jdbcTemplate.queryForObject("SELECT COUNT(*) FROM " + table, Integer.class));
		}
		return counts;
	}

	private static String body(ResultActions actions) throws Exception {
		return actions.andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);
	}

	// --- 정상: 새 책 ---

	@Test
	void finishedMonth면_201이고_DONE과_회독1_그달1일_MONTH_시작일없음으로_저장한다() throws Exception {
		Long memberId = member("qd-month");
		stubBook(937000001L);

		String response = body(quickDone(memberId, "{\"itemId\":937000001,\"finishedMonth\":\"2026-03\"}")
			.andExpect(status().isCreated())
			.andExpect(jsonPath("$.status").value("DONE"))
			.andExpect(jsonPath("$.itemId").value(937000001L))
			.andExpect(jsonPath("$.bookId").isNumber())
			.andExpect(jsonPath("$.fromWish").value(false))
			.andExpect(jsonPath("$.currentCycle.cycleNo").value(1))
			.andExpect(jsonPath("$.currentCycle.startedAt").value(nullValue()))
			.andExpect(jsonPath("$.currentCycle.finishedAt").value("2026-03-01"))
			.andExpect(jsonPath("$.currentCycle.finishedPrecision").value("MONTH")));

		// 응답에 상품 정보(제목 등)가 없다
		Map<String, Object> json = jsonMapper.readValue(response, new TypeReference<>() {
		});
		assertThat(json).containsOnlyKeys("userBookId", "bookId", "itemId", "status", "currentCycle", "fromWish");

		long userBookId = userBookIdOf(response);
		Map<String, Object> userBookRow = jdbcTemplate.queryForMap("SELECT * FROM user_book WHERE id = ?", userBookId);
		assertThat(userBookRow.get("status")).isEqualTo("DONE");
		assertThat(((Number) userBookRow.get("user_id")).longValue()).isEqualTo(memberId);

		Map<String, Object> cycle = onlyCycle(userBookId);
		assertThat(((Number) cycle.get("cycle_no")).intValue()).isEqualTo(1);
		assertThat(cycle.get("started_at")).isNull();
		assertThat(cycle.get("finished_at")).isEqualTo(java.sql.Date.valueOf("2026-03-01"));
		assertThat(cycle.get("finished_precision")).isEqualTo("MONTH");
		assertThat(((Number) cycle.get("user_id")).longValue()).isEqualTo(memberId);

		// 하루 기록은 만들지 않는다. book에는 식별자만
		assertThat(rowCounts().get("reading_log")).isZero();
		Map<String, Object> bookRow = jdbcTemplate.queryForMap("SELECT * FROM book");
		assertThat(bookRow.get("source")).isEqualTo("YES24");
		assertThat(bookRow.get("isbn13")).isEqualTo("9780937000001");
		assertThat(bookRow.get("custom_title")).isNull();
	}

	@Test
	void finishedDate면_그날_DAY로_저장한다() throws Exception {
		Long memberId = member("qd-date");
		stubBook(937000002L);

		String response = body(quickDone(memberId, "{\"itemId\":937000002,\"finishedDate\":\"2026-03-14\"}")
			.andExpect(status().isCreated())
			.andExpect(jsonPath("$.currentCycle.finishedAt").value("2026-03-14"))
			.andExpect(jsonPath("$.currentCycle.finishedPrecision").value("DAY")));

		Map<String, Object> cycle = onlyCycle(userBookIdOf(response));
		assertThat(cycle.get("started_at")).isNull();
		assertThat(cycle.get("finished_at")).isEqualTo(java.sql.Date.valueOf("2026-03-14"));
		assertThat(cycle.get("finished_precision")).isEqualTo("DAY");
	}

	@Test
	void finishedYear면_201이고_그해_1월1일_YEAR_시작일없음으로_저장한다() throws Exception {
		Long memberId = member("qd-year");
		stubBook(937000003L);

		String response = body(quickDone(memberId, "{\"itemId\":937000003,\"finishedYear\":2026}")
			.andExpect(status().isCreated())
			.andExpect(jsonPath("$.status").value("DONE"))
			.andExpect(jsonPath("$.currentCycle.cycleNo").value(1))
			.andExpect(jsonPath("$.currentCycle.startedAt").value(nullValue()))
			.andExpect(jsonPath("$.currentCycle.finishedAt").value("2026-01-01"))
			.andExpect(jsonPath("$.currentCycle.finishedPrecision").value("YEAR")));

		long userBookId = userBookIdOf(response);
		assertThat(statusOf(userBookId)).isEqualTo("DONE");
		Map<String, Object> cycle = onlyCycle(userBookId);
		assertThat(((Number) cycle.get("cycle_no")).intValue()).isEqualTo(1);
		assertThat(cycle.get("started_at")).isNull();
		assertThat(cycle.get("finished_at")).isEqualTo(java.sql.Date.valueOf("2026-01-01"));
		assertThat(cycle.get("finished_precision")).isEqualTo("YEAR");
		assertThat(rowCounts().get("reading_log")).isZero();
	}

	@Test
	void finishedYear_경계값_올해와_2000년은_201() throws Exception {
		Long memberId = member("qd-year-boundary");
		stubBook(937000015L);
		stubBook(937000016L);

		quickDone(memberId, "{\"itemId\":937000015,\"finishedYear\":" + Year.now(clock) + "}")
			.andExpect(status().isCreated())
			.andExpect(jsonPath("$.currentCycle.finishedAt").value(Year.now(clock) + "-01-01"));
		quickDone(memberId, "{\"itemId\":937000016,\"finishedYear\":2000}")
			.andExpect(status().isCreated())
			.andExpect(jsonPath("$.currentCycle.finishedAt").value("2000-01-01"))
			.andExpect(jsonPath("$.currentCycle.finishedPrecision").value("YEAR"));
	}

	@Test
	void 경계값_이번달_오늘_2000년1월_2000년1월1일은_201() throws Exception {
		Long memberId = member("qd-boundary");
		stubBook(937000011L);
		stubBook(937000012L);
		stubBook(937000013L);
		stubBook(937000014L);

		quickDone(memberId, "{\"itemId\":937000011,\"finishedMonth\":\"" + YearMonth.now(clock) + "\"}")
			.andExpect(status().isCreated());
		quickDone(memberId, "{\"itemId\":937000012,\"finishedDate\":\"" + today() + "\"}")
			.andExpect(status().isCreated());
		quickDone(memberId, "{\"itemId\":937000013,\"finishedMonth\":\"2000-01\"}")
			.andExpect(status().isCreated())
			.andExpect(jsonPath("$.currentCycle.finishedAt").value("2000-01-01"));
		quickDone(memberId, "{\"itemId\":937000014,\"finishedDate\":\"2000-01-01\"}")
			.andExpect(status().isCreated());
	}

	// --- 400: DB 변화 없음, YES24 호출 없음 ---

	@Test
	void 미래_달_미래_날짜_2000년_이전은_400이고_DB_변화가_없다() throws Exception {
		Long memberId = member("qd-range");
		Map<String, Integer> before = rowCounts();
		List<String> bodies = List.of(
				"{\"itemId\":937000021,\"finishedMonth\":\"" + YearMonth.now(clock).plusMonths(1) + "\"}",
				"{\"itemId\":937000021,\"finishedDate\":\"" + today().plusDays(1) + "\"}",
				"{\"itemId\":937000021,\"finishedMonth\":\"1999-12\"}",
				"{\"itemId\":937000021,\"finishedDate\":\"1999-12-31\"}",
				// 내년 연도, 2000년 이전 연도
				"{\"itemId\":937000021,\"finishedYear\":" + Year.now(clock).plusYears(1) + "}",
				"{\"itemId\":937000021,\"finishedYear\":1999}");

		for (String json : bodies) {
			quickDone(memberId, json).andExpect(status().isBadRequest())
				.andExpect(jsonPath("$.status").value(400))
				.andExpect(jsonPath("$.code").value("INVALID_REQUEST"));
		}

		verifyNoInteractions(bookSearchClient);
		assertThat(rowCounts()).isEqualTo(before);
	}

	@ParameterizedTest
	@ValueSource(strings = {
			// 둘 다 / 둘 다 없음
			"{\"itemId\":937000031,\"finishedMonth\":\"2026-03\",\"finishedDate\":\"2026-03-14\"}",
			"{\"itemId\":937000031}", "{\"itemId\":937000031,\"finishedMonth\":null,\"finishedDate\":null}",
			// finishedYear와 다른 하나 / 셋 다 / 셋 다 null
			"{\"itemId\":937000031,\"finishedYear\":2026,\"finishedMonth\":\"2026-03\"}",
			"{\"itemId\":937000031,\"finishedYear\":2026,\"finishedDate\":\"2026-03-14\"}",
			"{\"itemId\":937000031,\"finishedYear\":2026,\"finishedMonth\":\"2026-03\",\"finishedDate\":\"2026-03-14\"}",
			"{\"itemId\":937000031,\"finishedYear\":null,\"finishedMonth\":null,\"finishedDate\":null}",
			// 연도 범위 밖 (LocalDate로 만들 수 없는 값 포함) / 형식 오류
			"{\"itemId\":937000031,\"finishedYear\":-1000000000}", "{\"itemId\":937000031,\"finishedYear\":10000}",
			"{\"itemId\":937000031,\"finishedYear\":\"abc\"}",
			// itemId 없음·범위 밖
			"{\"finishedMonth\":\"2026-03\"}", "{\"itemId\":0,\"finishedMonth\":\"2026-03\"}",
			"{\"itemId\":-1,\"finishedMonth\":\"2026-03\"}",
			// 형식 오류 (역직렬화 실패)
			"{\"itemId\":937000031,\"finishedMonth\":\"2026-3\"}", "{\"itemId\":937000031,\"finishedMonth\":\"2026-13\"}",
			"{\"itemId\":937000031,\"finishedMonth\":\"2026-03-01\"}", "{\"itemId\":937000031,\"finishedMonth\":202603}",
			"{\"itemId\":937000031,\"finishedMonth\":\"abc\"}", "{\"itemId\":937000031,\"finishedDate\":\"2026-02-30\"}",
			"{\"itemId\":937000031,\"finishedDate\":\"2026-3-14\"}", "{\"itemId\":937000031,\"finishedDate\":\"2026-03\"}",
			"{\"itemId\":\"abc\",\"finishedMonth\":\"2026-03\"}", "{\"itemId\":", "" })
	void 모양이나_형식이_틀리면_400이고_DB_변화가_없다(String json) throws Exception {
		Long memberId = member("qd-shape");
		Map<String, Integer> before = rowCounts();

		quickDone(memberId, json).andExpect(status().isBadRequest())
			.andExpect(jsonPath("$.status").value(400))
			.andExpect(jsonPath("$.code").value("INVALID_REQUEST"));

		verifyNoInteractions(bookSearchClient);
		assertThat(rowCounts()).isEqualTo(before);
	}

	// --- 이미 서재에 있는 책 ---

	@Test
	void WISH_책이면_DONE과_회독1로_전환하고_201_fromWish_true이며_서재_항목은_그대로다() throws Exception {
		Long memberId = member("qd-wish");
		long id = userBook(memberId, 937000041L, "WISH");

		quickDone(memberId, "{\"itemId\":937000041,\"finishedMonth\":\"2026-05\"}")
			.andExpect(status().isCreated())
			.andExpect(jsonPath("$.userBookId").value(id))
			.andExpect(jsonPath("$.status").value("DONE"))
			.andExpect(jsonPath("$.fromWish").value(true))
			.andExpect(jsonPath("$.currentCycle.cycleNo").value(1))
			.andExpect(jsonPath("$.currentCycle.finishedAt").value("2026-05-01"))
			.andExpect(jsonPath("$.currentCycle.finishedPrecision").value("MONTH"));

		// 이미 있는 book이라 YES24를 부르지 않는다
		verify(bookSearchClient, never()).findByItemId(anyLong());
		assertThat(statusOf(id)).isEqualTo("DONE");
		assertThat(jdbcTemplate.queryForObject("SELECT COUNT(*) FROM user_book", Integer.class)).isEqualTo(1);
		Map<String, Object> cycle = onlyCycle(id);
		assertThat(((Number) cycle.get("cycle_no")).intValue()).isEqualTo(1);
		assertThat(cycle.get("started_at")).isNull();
		assertThat(cycle.get("finished_at")).isEqualTo(java.sql.Date.valueOf("2026-05-01"));
		assertThat(cycle.get("finished_precision")).isEqualTo("MONTH");
	}

	@ParameterizedTest
	@ValueSource(strings = { "READING", "PAUSED", "DONE" })
	void READING_PAUSED_DONE_책이면_409이고_기존_회독은_그대로다(String status) throws Exception {
		Long memberId = member("qd-conflict-" + status);
		long itemId = 937000050L + status.length();
		long id = userBook(memberId, itemId, status);
		if (status.equals("DONE")) {
			cycle(id, memberId, LocalDate.of(2026, 11, 3), LocalDate.of(2026, 11, 20), "DAY");
		}
		else {
			cycle(id, memberId, LocalDate.of(2026, 11, 3), null, null);
		}
		List<Map<String, Object>> cyclesBefore = cycles(id);
		Map<String, Integer> before = rowCounts();

		quickDone(memberId, "{\"itemId\":" + itemId + ",\"finishedMonth\":\"2026-03\"}")
			.andExpect(status().isConflict())
			.andExpect(jsonPath("$.status").value(409))
			.andExpect(jsonPath("$.code").value("ALREADY_IN_SHELF"));

		assertThat(statusOf(id)).isEqualTo(status);
		assertThat(cycles(id)).isEqualTo(cyclesBefore);
		assertThat(rowCounts()).isEqualTo(before);
		verify(bookSearchClient, never()).findByItemId(anyLong());
	}

	@Test
	void 같은_책을_다시_빠른_등록하면_409이고_회독은_1개다() throws Exception {
		Long memberId = member("qd-twice");
		stubBook(937000061L);
		String response = body(quickDone(memberId, "{\"itemId\":937000061,\"finishedMonth\":\"2026-03\"}")
			.andExpect(status().isCreated()));

		quickDone(memberId, "{\"itemId\":937000061,\"finishedDate\":\"2026-04-02\"}")
			.andExpect(status().isConflict())
			.andExpect(jsonPath("$.code").value("ALREADY_IN_SHELF"));

		assertThat(cycles(userBookIdOf(response))).hasSize(1);
		assertThat(onlyCycle(userBookIdOf(response)).get("finished_precision")).isEqualTo("MONTH");
	}

	// --- 10권 제한과 무관 ---

	@Test
	void READING_10권이어도_201() throws Exception {
		Long memberId = member("qd-limit");
		for (int i = 0; i < 10; i++) {
			long id = userBook(memberId, 937000100L + i, "READING");
			cycle(id, memberId, LocalDate.of(2026, 11, 3), null, null);
		}
		stubBook(937000111L);

		quickDone(memberId, "{\"itemId\":937000111,\"finishedMonth\":\"2026-03\"}").andExpect(status().isCreated());

		assertThat(jdbcTemplate.queryForObject("SELECT COUNT(*) FROM user_book WHERE user_id = ? AND status = 'READING'",
				Integer.class, memberId))
			.isEqualTo(10);
	}

	// --- 재독과 이전 회독 하한 ---

	@Test
	void MONTH_빠른_등록_후_재독하면_회독2이고_하루_기록_하한은_그달_1일이다() throws Exception {
		Long memberId = member("qd-reread-month");
		stubBook(937000121L);
		long id = userBookIdOf(body(quickDone(memberId, "{\"itemId\":937000121,\"finishedMonth\":\"2026-03\"}")
			.andExpect(status().isCreated())));

		reread(memberId, id).andExpect(status().isOk())
			.andExpect(jsonPath("$.status").value("READING"))
			.andExpect(jsonPath("$.currentCycle.cycleNo").value(2));
		assertThat(cycles(id)).hasSize(2);

		log(memberId, id, LocalDate.of(2026, 2, 28)).andExpect(status().isBadRequest())
			.andExpect(jsonPath("$.code").value("READ_DATE_BEFORE_PREVIOUS_CYCLE"));
		log(memberId, id, LocalDate.of(2026, 3, 1)).andExpect(status().isCreated());
	}

	@Test
	void YEAR_빠른_등록_후_재독하면_하루_기록_하한은_그해_1월1일이다() throws Exception {
		Long memberId = member("qd-reread-year");
		stubBook(937000123L);
		long id = userBookIdOf(body(quickDone(memberId, "{\"itemId\":937000123,\"finishedYear\":2026}")
			.andExpect(status().isCreated())));

		reread(memberId, id).andExpect(status().isOk()).andExpect(jsonPath("$.currentCycle.cycleNo").value(2));

		log(memberId, id, LocalDate.of(2025, 12, 31)).andExpect(status().isBadRequest())
			.andExpect(jsonPath("$.code").value("READ_DATE_BEFORE_PREVIOUS_CYCLE"));
		log(memberId, id, LocalDate.of(2026, 1, 1)).andExpect(status().isCreated());
	}

	@Test
	void DAY_빠른_등록_후_재독하면_하루_기록_하한은_그날이다() throws Exception {
		Long memberId = member("qd-reread-day");
		stubBook(937000122L);
		long id = userBookIdOf(body(quickDone(memberId, "{\"itemId\":937000122,\"finishedDate\":\"2026-03-14\"}")
			.andExpect(status().isCreated())));

		reread(memberId, id).andExpect(status().isOk()).andExpect(jsonPath("$.currentCycle.cycleNo").value(2));

		log(memberId, id, LocalDate.of(2026, 3, 13)).andExpect(status().isBadRequest())
			.andExpect(jsonPath("$.code").value("READ_DATE_BEFORE_PREVIOUS_CYCLE"));
		log(memberId, id, LocalDate.of(2026, 3, 14)).andExpect(status().isCreated());
	}

	// --- 클라이언트 값을 믿지 않음 ---

	@Test
	void 본문의_userId_isbn13_title은_무시하고_로그인_사용자와_서버가_확인한_isbn13으로_저장한다() throws Exception {
		Long memberId = member("qd-ignore");
		Long other = member("qd-ignore-other");
		stubBook(937000131L);

		quickDone(memberId, "{\"itemId\":937000131,\"finishedMonth\":\"2026-03\",\"userId\":" + other
				+ ",\"isbn13\":\"9799999999999\",\"title\":\"가짜 제목\"}")
			.andExpect(status().isCreated());

		assertThat(jdbcTemplate.queryForObject("SELECT user_id FROM user_book", Long.class)).isEqualTo(memberId);
		assertThat(jdbcTemplate.queryForObject("SELECT user_id FROM reading_cycle", Long.class)).isEqualTo(memberId);
		assertThat(jdbcTemplate.queryForObject("SELECT isbn13 FROM book", String.class)).isEqualTo("9780937000131");
		assertThat(jdbcTemplate.queryForObject("SELECT custom_title FROM book", String.class)).isNull();
	}

	// --- YES24 확인 실패: 담기와 같은 오류 ---

	@Test
	void YES24에_없는_상품이면_404_BOOK_NOT_FOUND이고_DB_변화가_없다() throws Exception {
		Long memberId = member("qd-not-found");
		given(bookSearchClient.findByItemId(937000141L)).willReturn(Optional.empty());
		Map<String, Integer> before = rowCounts();

		quickDone(memberId, "{\"itemId\":937000141,\"finishedMonth\":\"2026-03\"}")
			.andExpect(status().isNotFound())
			.andExpect(jsonPath("$.code").value("BOOK_NOT_FOUND"));

		assertThat(rowCounts()).isEqualTo(before);
	}

	@Test
	void ISBN이_978_979가_아닌_상품이면_404_BOOK_NOT_FOUND이고_DB_변화가_없다() throws Exception {
		Long memberId = member("qd-goods");
		given(bookSearchClient.findByItemId(937000142L))
			.willReturn(Optional.of(book(937000142L, "8800000371420")));
		Map<String, Integer> before = rowCounts();

		quickDone(memberId, "{\"itemId\":937000142,\"finishedMonth\":\"2026-03\"}")
			.andExpect(status().isNotFound())
			.andExpect(jsonPath("$.code").value("BOOK_NOT_FOUND"));

		assertThat(rowCounts()).isEqualTo(before);
	}

	@Test
	void YES24_한도_초과_장애면_503이고_DB_변화가_없다() throws Exception {
		Long memberId = member("qd-503");
		given(bookSearchClient.findByItemId(937000143L))
			.willThrow(new BookSearchRateLimitException(RateLimitScope.PER_SECOND));
		given(bookSearchClient.findByItemId(937000144L)).willThrow(new BookSearchUnavailableException());
		Map<String, Integer> before = rowCounts();

		quickDone(memberId, "{\"itemId\":937000143,\"finishedMonth\":\"2026-03\"}")
			.andExpect(status().isServiceUnavailable())
			.andExpect(jsonPath("$.code").value("BOOK_SEARCH_RATE_LIMITED"));
		quickDone(memberId, "{\"itemId\":937000144,\"finishedMonth\":\"2026-03\"}")
			.andExpect(status().isServiceUnavailable())
			.andExpect(jsonPath("$.code").value("BOOK_SEARCH_UNAVAILABLE"));

		assertThat(rowCounts()).isEqualTo(before);
	}

	// --- 보안 ---

	@Test
	void 로그인_없이_보내면_401이고_YES24를_부르지_않는다() throws Exception {
		Cookie xsrf = mockMvc.perform(get("/api/me")).andReturn().getResponse().getCookie(CSRF_COOKIE);
		assertThat(xsrf).isNotNull();
		Map<String, Integer> before = rowCounts();

		mockMvc.perform(post(PATH).cookie(xsrf)
			.header(CSRF_HEADER, xsrf.getValue())
			.contentType(MediaType.APPLICATION_JSON)
			.content("{\"itemId\":937000151,\"finishedMonth\":\"2026-03\"}"))
			.andExpect(status().isUnauthorized())
			.andExpect(jsonPath("$.code").value("UNAUTHORIZED"));

		verifyNoInteractions(bookSearchClient);
		assertThat(rowCounts()).isEqualTo(before);
	}

	@Test
	void CSRF_토큰_없이_보내면_403이고_YES24를_부르지_않는다() throws Exception {
		Long memberId = member("qd-no-csrf");
		Map<String, Integer> before = rowCounts();

		mockMvc.perform(post(PATH).with(login(memberId))
			.contentType(MediaType.APPLICATION_JSON)
			.content("{\"itemId\":937000152,\"finishedMonth\":\"2026-03\"}"))
			.andExpect(status().isForbidden())
			.andExpect(jsonPath("$.code").value("INVALID_CSRF_TOKEN"));

		verifyNoInteractions(bookSearchClient);
		assertThat(rowCounts()).isEqualTo(before);
	}

}
