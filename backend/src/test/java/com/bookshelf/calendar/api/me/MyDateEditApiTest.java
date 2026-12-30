package com.bookshelf.calendar.api.me;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.oauth2Login;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.bookshelf.calendar.TestcontainersConfiguration;
import com.bookshelf.calendar.auth.LoginMember;
import com.bookshelf.calendar.domain.member.Member;
import com.bookshelf.calendar.domain.member.MemberRepository;
import com.bookshelf.calendar.external.booksearch.BookSearchClient;
import jakarta.servlet.http.Cookie;
import java.sql.Date;
import java.time.Clock;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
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

/**
 * 날짜 고치기 (#159): 완독한 날(PATCH /api/me/books/{id}/finished), 읽은 날짜(PATCH /api/me/logs/{id}의 readDate),
 * 완독한 책에 읽은 날 추가(POST /api/me/books/{id}/finished-logs). 남의 id·없는 id의 404는 MyIdorApiTest가 확인한다.
 * 테스트 구성은 다른 API 테스트와 같게 두어 컨텍스트를 공유한다. itemId는 926xxxxxx를 쓴다.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
class MyDateEditApiTest {

	private static final String PATH = "/api/me/logs";
	private static final String CSRF_COOKIE = "XSRF-TOKEN";
	private static final String CSRF_HEADER = "X-XSRF-TOKEN";

	@Autowired
	MockMvc mockMvc;

	@Autowired
	MemberRepository memberRepository;

	@Autowired
	JdbcTemplate jdbcTemplate;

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

	private long cycle(long userBookId, Long memberId, int cycleNo, LocalDate startedAt, LocalDate finishedAt,
			String precision, Integer currentPage) {
		Map<String, Object> values = new HashMap<>();
		values.put("user_book_id", userBookId);
		values.put("user_id", memberId);
		values.put("cycle_no", cycleNo);
		values.put("started_at", startedAt);
		values.put("finished_at", finishedAt);
		values.put("finished_precision", precision);
		values.put("current_page", currentPage);
		return insert("reading_cycle", values);
	}

	private long log(long cycleId, Long memberId, LocalDate readDate, Integer startPage, Integer endPage,
			String memo) {
		Map<String, Object> values = new HashMap<>();
		values.put("cycle_id", cycleId);
		values.put("user_id", memberId);
		values.put("read_date", readDate);
		values.put("start_page", startPage);
		values.put("end_page", endPage);
		values.put("memo", memo);
		return insert("reading_log", values);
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

	private ResultActions patchLog(Long memberId, long logId, String json) throws Exception {
		Cookie xsrf = csrfCookie(memberId);
		return mockMvc.perform(patch(PATH + "/" + logId).with(login(memberId))
			.cookie(xsrf)
			.header(CSRF_HEADER, xsrf.getValue())
			.contentType(MediaType.APPLICATION_JSON)
			.content(json));
	}

	private List<Map<String, Object>> logsOfCycle(long cycleId) {
		return jdbcTemplate.queryForList("SELECT * FROM reading_log WHERE cycle_id = ? ORDER BY read_date", cycleId);
	}

	private Map<String, Object> cycleRow(long cycleId) {
		return jdbcTemplate.queryForMap("SELECT * FROM reading_cycle WHERE id = ?", cycleId);
	}

	private LocalDate today() {
		return LocalDate.now(clock);
	}

	private static LocalDate date(Object value) {
		return (value == null) ? null : ((Date) value).toLocalDate();
	}

	private static LocalDate d(String date) {
		return LocalDate.parse(date);
	}

	private ResultActions patchFinished(Long memberId, long userBookId, int cycleNo, String finished)
			throws Exception {
		Cookie xsrf = csrfCookie(memberId);
		return mockMvc.perform(patch("/api/me/books/" + userBookId + "/finished").with(login(memberId))
			.cookie(xsrf)
			.header(CSRF_HEADER, xsrf.getValue())
			.contentType(MediaType.APPLICATION_JSON)
			.content("{\"cycleNo\":" + cycleNo + "," + finished + "}"));
	}

	private ResultActions addLog(Long memberId, long userBookId, int cycleNo, LocalDate readDate) throws Exception {
		Cookie xsrf = csrfCookie(memberId);
		return mockMvc.perform(post("/api/me/books/" + userBookId + "/finished-logs").with(login(memberId))
			.cookie(xsrf)
			.header(CSRF_HEADER, xsrf.getValue())
			.contentType(MediaType.APPLICATION_JSON)
			.content("{\"cycleNo\":" + cycleNo + ",\"readDate\":\"" + readDate + "\",\"endPage\":80}"));
	}

	private ResultActions moveLog(Long memberId, long logId, LocalDate readDate) throws Exception {
		return patchLog(memberId, logId, "{\"readDate\":\"" + readDate + "\",\"endPage\":20}");
	}

	private static String day(String date) {
		return "\"finishedDate\":\"" + date + "\"";
	}

	private void assertFinished(long cycleId, String finishedAt, String precision) {
		Map<String, Object> row = cycleRow(cycleId);
		assertThat(date(row.get("finished_at"))).isEqualTo(d(finishedAt));
		assertThat(row.get("finished_precision")).isEqualTo(precision);
	}

	private void assertStarted(long cycleId, String startedAt) {
		assertThat(date(cycleRow(cycleId).get("started_at"))).isEqualTo((startedAt == null) ? null : d(startedAt));
	}

	private String statusOf(long userBookId) {
		return jdbcTemplate.queryForObject("SELECT status FROM user_book WHERE id = ?", String.class, userBookId);
	}

	private List<LocalDate> datesOf(long cycleId) {
		return logsOfCycle(cycleId).stream().map(row -> date(row.get("read_date"))).toList();
	}

	// --- 완독한 날 고치기 ---

	@Test
	void 달만_알던_완독을_날짜로_달로_해로_고치고_시작일은_모르는_채로_둔다() throws Exception {
		Long me = member("fin-precision");
		long id = userBook(me, 926000001L, "DONE");
		long cycleId = cycle(id, me, 1, null, d("2026-03-01"), "MONTH", null);

		patchFinished(me, id, 1, day("2026-03-14")).andExpect(status().isOk())
			.andExpect(jsonPath("$.userBookId").value(id))
			.andExpect(jsonPath("$.cycle.cycleNo").value(1))
			.andExpect(jsonPath("$.cycle.finishedAt").value("2026-03-14"))
			.andExpect(jsonPath("$.cycle.finishedPrecision").value("DAY"));
		assertFinished(cycleId, "2026-03-14", "DAY");

		patchFinished(me, id, 1, "\"finishedMonth\":\"2026-05\"").andExpect(status().isOk());
		assertFinished(cycleId, "2026-05-01", "MONTH");

		patchFinished(me, id, 1, "\"finishedYear\":2025").andExpect(status().isOk());
		assertFinished(cycleId, "2025-01-01", "YEAR");

		assertStarted(cycleId, null);
		assertThat(statusOf(id)).isEqualTo("DONE");
		assertThat(logsOfCycle(cycleId)).isEmpty();
	}

	@Test
	void 완독일은_오늘까지_되고_미래와_2000년_이전과_잘못된_본문은_400() throws Exception {
		Long me = member("fin-range");
		long id = userBook(me, 926000002L, "DONE");
		long cycleId = cycle(id, me, 1, null, d("2026-03-01"), "MONTH", null);

		for (String bad : List.of(day(today().plusDays(1).toString()),
				"\"finishedMonth\":\"" + today().plusMonths(1).toString().substring(0, 7) + "\"",
				"\"finishedYear\":" + (today().getYear() + 1), day("1999-12-31"), "\"finishedYear\":1999",
				day("2026-02-30"), "\"x\":1", day("2026-03-14") + ",\"finishedYear\":2026")) {
			patchFinished(me, id, 1, bad).andExpect(status().isBadRequest())
				.andExpect(jsonPath("$.code").value("INVALID_REQUEST"));
		}
		assertFinished(cycleId, "2026-03-01", "MONTH");

		patchFinished(me, id, 1, day(today().toString())).andExpect(status().isOk());
	}

	@Test
	void 완독일은_마지막_하루_기록보다_빠를_수_없고_달과_해는_마지막_날로_본다() throws Exception {
		Long me = member("fin-last-log");
		long id = userBook(me, 926000003L, "DONE");
		long cycleId = cycle(id, me, 1, d("2026-03-02"), d("2026-04-20"), "DAY", null);
		log(cycleId, me, d("2026-03-10"), null, null, null);
		log(cycleId, me, d("2026-03-20"), null, null, null);

		for (String early : List.of(day("2026-03-19"), "\"finishedMonth\":\"2026-02\"", "\"finishedYear\":2025")) {
			patchFinished(me, id, 1, early).andExpect(status().isConflict())
				.andExpect(jsonPath("$.code").value("FINISH_BEFORE_LAST_LOG"));
		}
		assertFinished(cycleId, "2026-04-20", "DAY");

		for (String ok : List.of(day("2026-03-20"), "\"finishedMonth\":\"2026-03\"", "\"finishedYear\":2026")) {
			patchFinished(me, id, 1, ok).andExpect(status().isOk());
		}
		assertStarted(cycleId, "2026-03-02");
	}

	@ParameterizedTest
	@CsvSource({ "finishedDate,2026-02-10,2026-02-10", "finishedMonth,2026-02,2026-02-28",
			"finishedMonth,2026-03,2026-03-05" })
	void 시작일보다_이른_때로_고치면_시작일도_앞당긴다(String field, String value, String startedAt) throws Exception {
		Long me = member("fin-start");
		long id = userBook(me, 926000004L, "DONE");
		long cycleId = cycle(id, me, 1, d("2026-03-05"), d("2026-03-20"), "DAY", null);

		patchFinished(me, id, 1, "\"" + field + "\":\"" + value + "\"").andExpect(status().isOk());
		assertStarted(cycleId, startedAt);
	}

	@Test
	void 다시_읽은_책은_앞뒤_회독과_순서가_뒤바뀌지_않는다() throws Exception {
		Long me = member("fin-order");
		long id = userBook(me, 926000005L, "DONE");
		long first = cycle(id, me, 1, d("2026-01-05"), d("2026-02-10"), "DAY", null);
		long second = cycle(id, me, 2, d("2026-05-03"), d("2026-06-10"), "DAY", null);

		patchFinished(me, id, 1, day("2026-05-04")).andExpect(status().isConflict())
			.andExpect(jsonPath("$.code").value("CYCLE_ORDER_CONFLICT"));
		patchFinished(me, id, 1, "\"finishedMonth\":\"2026-06\"").andExpect(status().isConflict());
		patchFinished(me, id, 2, day("2026-02-09")).andExpect(status().isConflict())
			.andExpect(jsonPath("$.code").value("CYCLE_ORDER_CONFLICT"));
		patchFinished(me, id, 2, "\"finishedMonth\":\"2026-01\"").andExpect(status().isConflict());
		assertFinished(first, "2026-02-10", "DAY");
		assertFinished(second, "2026-06-10", "DAY");

		// 경계는 허용한다. 회독 1만 바뀌고 회독 2는 그대로다
		patchFinished(me, id, 1, "\"finishedMonth\":\"2026-05\"").andExpect(status().isOk());
		assertFinished(first, "2026-05-01", "MONTH");
		assertFinished(second, "2026-06-10", "DAY");
		patchFinished(me, id, 2, day("2026-05-01")).andExpect(status().isOk());
		assertStarted(second, "2026-05-01");
	}

	@Test
	void 읽는_중인_회독은_409이고_없는_회독과_WISH는_404() throws Exception {
		Long me = member("fin-not-done");
		long id = userBook(me, 926000006L, "READING");
		cycle(id, me, 1, d("2026-01-05"), d("2026-02-10"), "DAY", null);
		long second = cycle(id, me, 2, d("2026-05-03"), null, null, null);
		long wish = userBook(me, 926000007L, "WISH");

		patchFinished(me, id, 2, day("2026-06-01")).andExpect(status().isConflict())
			.andExpect(jsonPath("$.code").value("CYCLE_NOT_FINISHED"));
		addLog(me, id, 2, d("2026-06-01")).andExpect(status().isConflict())
			.andExpect(jsonPath("$.code").value("CYCLE_NOT_FINISHED"));
		patchFinished(me, id, 3, day("2026-06-01")).andExpect(status().isNotFound());
		addLog(me, id, 3, d("2026-06-01")).andExpect(status().isNotFound());
		patchFinished(me, wish, 1, day("2026-06-01")).andExpect(status().isNotFound());
		assertThat(cycleRow(second).get("finished_at")).isNull();

		// 다시 읽는 중이어도 끝난 회독 1은 고칠 수 있고 상태는 그대로다
		patchFinished(me, id, 1, day("2026-02-11")).andExpect(status().isOk());
		assertThat(statusOf(id)).isEqualTo("READING");
	}

	// --- 완독한 책에 읽은 날 추가 ---

	@Test
	void 달만_아는_완독에_읽은_날을_추가해도_상태와_완독_시점은_그대로다() throws Exception {
		Long me = member("add-month");
		long id = userBook(me, 926000008L, "DONE");
		long cycleId = cycle(id, me, 1, null, d("2026-03-01"), "MONTH", null);

		for (String readDate : List.of("2026-03-08", "2026-03-05", "2026-03-31")) {
			addLog(me, id, 1, d(readDate)).andExpect(status().isCreated())
				.andExpect(jsonPath("$.cycleNo").value(1))
				.andExpect(jsonPath("$.readDate").value(readDate))
				.andExpect(jsonPath("$.endPage").value(80));
		}
		addLog(me, id, 1, d("2026-04-01")).andExpect(status().isConflict())
			.andExpect(jsonPath("$.code").value("READ_DATE_AFTER_FINISH"));
		addLog(me, id, 1, d("2026-03-05")).andExpect(status().isConflict())
			.andExpect(jsonPath("$.code").value("LOG_ALREADY_EXISTS"));
		addLog(me, id, 1, today().plusDays(1)).andExpect(status().isBadRequest())
			.andExpect(jsonPath("$.code").value("FUTURE_READ_DATE"));

		assertThat(datesOf(cycleId)).containsExactly(d("2026-03-05"), d("2026-03-08"), d("2026-03-31"));
		assertThat(statusOf(id)).isEqualTo("DONE");
		assertFinished(cycleId, "2026-03-01", "MONTH");
		assertStarted(cycleId, "2026-03-05");
	}

	@Test
	void 읽은_날은_앞_회독_완독보다_빠르거나_다음_회독_시작보다_늦을_수_없다() throws Exception {
		Long me = member("add-order");
		long id = userBook(me, 926000009L, "DONE");
		cycle(id, me, 1, d("2026-01-05"), d("2026-02-10"), "DAY", null);
		long second = cycle(id, me, 2, d("2026-03-01"), d("2026-03-01"), "MONTH", null);
		cycle(id, me, 3, d("2026-03-20"), d("2026-04-01"), "DAY", null);

		addLog(me, id, 2, d("2026-02-09")).andExpect(status().isBadRequest())
			.andExpect(jsonPath("$.code").value("READ_DATE_BEFORE_PREVIOUS_CYCLE"));
		addLog(me, id, 2, d("2026-03-21")).andExpect(status().isConflict())
			.andExpect(jsonPath("$.code").value("CYCLE_ORDER_CONFLICT"));
		addLog(me, id, 2, d("2026-03-20")).andExpect(status().isCreated());
		assertThat(datesOf(second)).containsExactly(d("2026-03-20"));
	}

	// --- 읽은 날짜 옮기기 ---

	@Test
	void 읽는_중인_책의_기록을_옮기면_이른_날일_때만_시작일이_앞당겨진다() throws Exception {
		Long me = member("move-reading");
		long id = userBook(me, 926000010L, "READING");
		long cycleId = cycle(id, me, 1, d("2026-11-03"), null, null, null);
		long logId = log(cycleId, me, d("2026-11-10"), 1, 30, "메모");
		log(cycleId, me, d("2026-11-12"), null, null, null);

		moveLog(me, logId, d("2026-11-15")).andExpect(status().isOk())
			.andExpect(jsonPath("$.readDate").value("2026-11-15"));
		assertStarted(cycleId, "2026-11-03");
		moveLog(me, logId, d("2026-11-01")).andExpect(status().isOk());
		assertStarted(cycleId, "2026-11-01");

		moveLog(me, logId, d("2026-11-12")).andExpect(status().isConflict())
			.andExpect(jsonPath("$.code").value("LOG_ALREADY_EXISTS"));
		moveLog(me, logId, today().plusDays(1)).andExpect(status().isBadRequest())
			.andExpect(jsonPath("$.code").value("FUTURE_READ_DATE"));
		// 같은 날짜를 보내는 것은 날짜를 바꾸지 않는 수정이다
		moveLog(me, logId, d("2026-11-01")).andExpect(status().isOk());
		assertThat(datesOf(cycleId)).containsExactly(d("2026-11-01"), d("2026-11-12"));
		assertThat(cycleRow(cycleId).get("finished_at")).isNull();
	}

	@Test
	void 완독한_날의_기록을_옮기면_완독일도_함께_옮기고_다른_기록은_완독일을_넘지_못한다() throws Exception {
		Long me = member("move-finish");
		long id = userBook(me, 926000011L, "DONE");
		long cycleId = cycle(id, me, 1, d("2026-11-03"), d("2026-11-20"), "DAY", null);
		long middle = log(cycleId, me, d("2026-11-10"), null, null, null);
		long last = log(cycleId, me, d("2026-11-20"), null, null, null);

		moveLog(me, middle, d("2026-11-21")).andExpect(status().isConflict())
			.andExpect(jsonPath("$.code").value("READ_DATE_AFTER_FINISH"));
		moveLog(me, last, d("2026-11-09")).andExpect(status().isConflict())
			.andExpect(jsonPath("$.code").value("FINISH_BEFORE_LAST_LOG"));
		assertFinished(cycleId, "2026-11-20", "DAY");
		assertThat(datesOf(cycleId)).containsExactly(d("2026-11-10"), d("2026-11-20"));

		moveLog(me, last, d("2026-11-25")).andExpect(status().isOk());
		assertFinished(cycleId, "2026-11-25", "DAY");
		moveLog(me, last, d("2026-11-15")).andExpect(status().isOk());
		assertFinished(cycleId, "2026-11-15", "DAY");
		assertThat(statusOf(id)).isEqualTo("DONE");
	}

	@Test
	void 달만_아는_완독의_1일_기록을_옮겨도_완독_시점은_그대로다() throws Exception {
		Long me = member("move-month");
		long id = userBook(me, 926000012L, "DONE");
		long cycleId = cycle(id, me, 1, null, d("2026-03-01"), "MONTH", null);
		long logId = log(cycleId, me, d("2026-03-01"), null, null, null);

		moveLog(me, logId, d("2026-03-31")).andExpect(status().isOk());
		assertFinished(cycleId, "2026-03-01", "MONTH");
		moveLog(me, logId, d("2026-04-01")).andExpect(status().isConflict())
			.andExpect(jsonPath("$.code").value("READ_DATE_AFTER_FINISH"));
	}

	@Test
	void 기록을_옮길_때도_앞뒤_회독과_순서가_뒤바뀌지_않는다() throws Exception {
		Long me = member("move-order");
		long id = userBook(me, 926000013L, "READING");
		long first = cycle(id, me, 1, d("2026-01-05"), d("2026-02-10"), "DAY", null);
		long finishLog = log(first, me, d("2026-02-10"), null, null, null);
		long second = cycle(id, me, 2, d("2026-03-01"), null, null, null);
		long secondLog = log(second, me, d("2026-03-05"), null, null, null);

		moveLog(me, finishLog, d("2026-03-02")).andExpect(status().isConflict())
			.andExpect(jsonPath("$.code").value("CYCLE_ORDER_CONFLICT"));
		moveLog(me, secondLog, d("2026-02-09")).andExpect(status().isBadRequest())
			.andExpect(jsonPath("$.code").value("READ_DATE_BEFORE_PREVIOUS_CYCLE"));
		assertFinished(first, "2026-02-10", "DAY");
		assertStarted(second, "2026-03-01");
	}

}
