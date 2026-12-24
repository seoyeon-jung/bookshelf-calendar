package com.bookshelf.calendar.api.me;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.oauth2Login;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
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
import java.nio.charset.StandardCharsets;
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
 * POST·PATCH·DELETE /api/me/logs: 하루 기록 (기획서 4.4, #27). 기록은 그 책의 현재 회독(cycle_no 최대)에 붙는다.
 * "오늘"은 Clock 빈(KST)으로 정한다. Clock을 가짜로 바꾸면 컨텍스트가 갈라지므로 LocalDate.now(clock)을 기준으로 쓴다.
 * CSRF는 GET으로 받은 XSRF-TOKEN 쿠키 값을 헤더로 보낸다 (csrf() 헬퍼 미사용).
 * 테스트 구성(@MockitoBean BookSearchClient 하나)은 다른 API 테스트와 같게 두어 컨텍스트를 공유한다. itemId는 924xxxxxx를 쓴다.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
class MyLogApiTest {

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

	/** 회독 1(시작 2026-11-03, 진행 중)을 가진 READING·PAUSED 책. 회독 id를 [0]에, 서재 항목 id를 [1]에 */
	private long[] activeBook(Long memberId, long itemId, String status) {
		long id = userBook(memberId, itemId, status);
		long cycleId = cycle(id, memberId, 1, LocalDate.of(2026, 11, 3), null, null, null);
		return new long[] { cycleId, id };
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

	private ResultActions postLog(Long memberId, String json) throws Exception {
		Cookie xsrf = csrfCookie(memberId);
		return mockMvc.perform(post(PATH).with(login(memberId))
			.cookie(xsrf)
			.header(CSRF_HEADER, xsrf.getValue())
			.contentType(MediaType.APPLICATION_JSON)
			.content(json));
	}

	private ResultActions postLog(Long memberId, long userBookId, LocalDate readDate) throws Exception {
		return postLog(memberId, "{\"userBookId\":" + userBookId + ",\"readDate\":\"" + readDate + "\"}");
	}

	private ResultActions postLog(Long memberId, long userBookId, LocalDate readDate, String extra)
			throws Exception {
		return postLog(memberId,
				"{\"userBookId\":" + userBookId + ",\"readDate\":\"" + readDate + "\"," + extra + "}");
	}

	private ResultActions patchLog(Long memberId, long logId, String json) throws Exception {
		Cookie xsrf = csrfCookie(memberId);
		return mockMvc.perform(patch(PATH + "/" + logId).with(login(memberId))
			.cookie(xsrf)
			.header(CSRF_HEADER, xsrf.getValue())
			.contentType(MediaType.APPLICATION_JSON)
			.content(json));
	}

	private ResultActions deleteLog(Long memberId, long logId) throws Exception {
		Cookie xsrf = csrfCookie(memberId);
		return mockMvc.perform(delete(PATH + "/" + logId).with(login(memberId))
			.cookie(xsrf)
			.header(CSRF_HEADER, xsrf.getValue()));
	}

	private List<Map<String, Object>> logsOfCycle(long cycleId) {
		return jdbcTemplate.queryForList("SELECT * FROM reading_log WHERE cycle_id = ? ORDER BY read_date", cycleId);
	}

	private List<Map<String, Object>> allLogs() {
		return jdbcTemplate.queryForList("SELECT * FROM reading_log ORDER BY id");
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

	private static Integer integer(Object value) {
		return (value == null) ? null : ((Number) value).intValue();
	}

	private static long id(Object value) {
		return ((Number) value).longValue();
	}

	// --- 기록하기 ---

	@Test
	void READING_책에_오늘_기록하면_201이고_현재_회독과_로그인_사용자로_저장된다() throws Exception {
		Long me = member("log-basic");
		long[] book = activeBook(me, 924000001L, "READING");
		LocalDate today = today();

		String body = postLog(me, book[1], today, "\"startPage\":10,\"endPage\":42,\"memo\":\"좋은 문장\"")
			.andExpect(status().isCreated())
			.andExpect(jsonPath("$.userBookId").value(book[1]))
			.andExpect(jsonPath("$.cycleNo").value(1))
			.andExpect(jsonPath("$.readDate").value(today.toString()))
			.andExpect(jsonPath("$.startPage").value(10))
			.andExpect(jsonPath("$.endPage").value(42))
			.andExpect(jsonPath("$.memo").value("좋은 문장"))
			.andReturn()
			.getResponse()
			.getContentAsString(StandardCharsets.UTF_8);

		// 응답은 DTO 필드만 (엔티티의 user·cycle 등이 나가지 않음)
		Map<String, Object> json = jsonMapper.readValue(body, new TypeReference<>() {
		});
		assertThat(json).containsOnlyKeys("logId", "userBookId", "cycleNo", "readDate", "startPage", "endPage", "memo");

		List<Map<String, Object>> logs = allLogs();
		assertThat(logs).hasSize(1);
		Map<String, Object> row = logs.get(0);
		assertThat(id(row.get("id"))).isEqualTo(((Number) json.get("logId")).longValue());
		assertThat(id(row.get("cycle_id"))).isEqualTo(book[0]);
		assertThat(id(row.get("user_id"))).isEqualTo(me);
		assertThat(date(row.get("read_date"))).isEqualTo(today);
		assertThat(row.get("memo")).isEqualTo("좋은 문장");
	}

	@Test
	void 쪽수와_메모_없이도_기록된다() throws Exception {
		Long me = member("log-minimal");
		long[] book = activeBook(me, 924000002L, "READING");

		postLog(me, book[1], today()).andExpect(status().isCreated())
			.andExpect(jsonPath("$.startPage").doesNotExist())
			.andExpect(jsonPath("$.endPage").doesNotExist())
			.andExpect(jsonPath("$.memo").doesNotExist());

		assertThat(logsOfCycle(book[0])).hasSize(1);
		assertThat(cycleRow(book[0]).get("current_page")).isNull();
	}

	@Test
	void 재독한_책에_기록하면_회독_2에_붙고_회독_1의_기록은_그대로다() throws Exception {
		Long me = member("log-reread");
		long id = userBook(me, 924000003L, "READING");
		long first = cycle(id, me, 1, LocalDate.of(2026, 10, 1), LocalDate.of(2026, 10, 20), "DAY", 300);
		long second = cycle(id, me, 2, LocalDate.of(2026, 11, 3), null, null, null);
		long oldLog = log(first, me, LocalDate.of(2026, 10, 10), 1, 100, "첫 회독");
		List<Map<String, Object>> firstLogsBefore = logsOfCycle(first);

		postLog(me, id, today()).andExpect(status().isCreated()).andExpect(jsonPath("$.cycleNo").value(2));

		assertThat(logsOfCycle(second)).hasSize(1);
		assertThat(logsOfCycle(first)).isEqualTo(firstLogsBefore);
		assertThat(id(logsOfCycle(first).get(0).get("id"))).isEqualTo(oldLog);
	}

	@Test
	void PAUSED_책에도_기록할_수_있다() throws Exception {
		Long me = member("log-paused");
		long[] book = activeBook(me, 924000004L, "PAUSED");

		postLog(me, book[1], today()).andExpect(status().isCreated());

		assertThat(logsOfCycle(book[0])).hasSize(1);
		assertThat(jdbcTemplate.queryForObject("SELECT status FROM user_book WHERE id = ?", String.class, book[1]))
			.isEqualTo("PAUSED");
	}

	@Test
	void WISH_책에_기록하면_409_INVALID_LOG_STATUS() throws Exception {
		Long me = member("log-wish");
		long id = userBook(me, 924000005L, "WISH");

		postLog(me, id, today()).andExpect(status().isConflict())
			.andExpect(jsonPath("$.code").value("INVALID_LOG_STATUS"));

		assertThat(allLogs()).isEmpty();
	}

	@Test
	void DONE_책에_기록하면_409_INVALID_LOG_STATUS() throws Exception {
		Long me = member("log-done");
		long id = userBook(me, 924000006L, "DONE");
		long cycleId = cycle(id, me, 1, LocalDate.of(2026, 11, 3), LocalDate.of(2026, 11, 20), "DAY", null);
		Map<String, Object> cycleBefore = cycleRow(cycleId);

		postLog(me, id, LocalDate.of(2026, 11, 10)).andExpect(status().isConflict())
			.andExpect(jsonPath("$.code").value("INVALID_LOG_STATUS"));

		assertThat(allLogs()).isEmpty();
		assertThat(cycleRow(cycleId)).isEqualTo(cycleBefore);
	}

	@Test
	void 내일_날짜는_400_FUTURE_READ_DATE() throws Exception {
		Long me = member("log-future");
		long[] book = activeBook(me, 924000007L, "READING");

		postLog(me, book[1], today().plusDays(1)).andExpect(status().isBadRequest())
			.andExpect(jsonPath("$.code").value("FUTURE_READ_DATE"));

		assertThat(allLogs()).isEmpty();
	}

	@Test
	void 회독_시작일보다_이른_날짜면_시작일이_그_날로_당겨진다() throws Exception {
		Long me = member("log-earlier");
		long[] book = activeBook(me, 924000008L, "READING");

		postLog(me, book[1], LocalDate.of(2026, 10, 28)).andExpect(status().isCreated());

		assertThat(date(cycleRow(book[0]).get("started_at"))).isEqualTo(LocalDate.of(2026, 10, 28));
	}

	@Test
	void 회독_시작일보다_늦은_날짜면_시작일은_그대로다() throws Exception {
		Long me = member("log-later");
		long[] book = activeBook(me, 924000009L, "READING");

		postLog(me, book[1], LocalDate.of(2026, 11, 5)).andExpect(status().isCreated());

		assertThat(date(cycleRow(book[0]).get("started_at"))).isEqualTo(LocalDate.of(2026, 11, 3));
	}

	@Test
	void 회독_2는_이전_회독_완독일과_같은_날은_201이고_하루_전은_400() throws Exception {
		Long me = member("log-prev-day");
		long id = userBook(me, 924000010L, "READING");
		cycle(id, me, 1, LocalDate.of(2026, 10, 1), LocalDate.of(2026, 10, 20), "DAY", null);
		long second = cycle(id, me, 2, LocalDate.of(2026, 11, 3), null, null, null);

		postLog(me, id, LocalDate.of(2026, 10, 19)).andExpect(status().isBadRequest())
			.andExpect(jsonPath("$.code").value("READ_DATE_BEFORE_PREVIOUS_CYCLE"));
		assertThat(allLogs()).isEmpty();
		assertThat(date(cycleRow(second).get("started_at"))).isEqualTo(LocalDate.of(2026, 11, 3));

		postLog(me, id, LocalDate.of(2026, 10, 20)).andExpect(status().isCreated())
			.andExpect(jsonPath("$.cycleNo").value(2));
		// 회독 2의 시작일은 이전 회독 완독일까지만 당겨진다
		assertThat(date(cycleRow(second).get("started_at"))).isEqualTo(LocalDate.of(2026, 10, 20));
	}

	@Test
	void 이전_회독이_월_단위_완독이면_그_달_1일부터_기록할_수_있다() throws Exception {
		Long me = member("log-prev-month");
		long id = userBook(me, 924000011L, "READING");
		// 빠른 등록: finished_at = 해당 월 1일, MONTH
		cycle(id, me, 1, null, LocalDate.of(2026, 10, 1), "MONTH", null);
		cycle(id, me, 2, LocalDate.of(2026, 11, 3), null, null, null);

		postLog(me, id, LocalDate.of(2026, 9, 30)).andExpect(status().isBadRequest())
			.andExpect(jsonPath("$.code").value("READ_DATE_BEFORE_PREVIOUS_CYCLE"));
		postLog(me, id, LocalDate.of(2026, 10, 1)).andExpect(status().isCreated());
		postLog(me, id, LocalDate.of(2026, 10, 15)).andExpect(status().isCreated());
	}

	@Test
	void 같은_날_두_번째_기록은_409이고_DB에는_1행이다() throws Exception {
		Long me = member("log-duplicate");
		long[] book = activeBook(me, 924000012L, "READING");

		postLog(me, book[1], today(), "\"memo\":\"처음\"").andExpect(status().isCreated());
		postLog(me, book[1], today(), "\"memo\":\"두 번째\"").andExpect(status().isConflict())
			.andExpect(jsonPath("$.code").value("LOG_ALREADY_EXISTS"));

		List<Map<String, Object>> logs = logsOfCycle(book[0]);
		assertThat(logs).hasSize(1);
		assertThat(logs.get(0).get("memo")).isEqualTo("처음");
	}

	// --- 쪽수·메모 검증 ---

	@ParameterizedTest
	@ValueSource(strings = { "\"startPage\":0", "\"endPage\":0", "\"startPage\":-1", "\"startPage\":50,\"endPage\":49" })
	void 쪽수가_1보다_작거나_시작이_끝보다_크면_400(String pages) throws Exception {
		Long me = member("log-bad-pages");
		long[] book = activeBook(me, 924000013L, "READING");

		postLog(me, book[1], today(), pages).andExpect(status().isBadRequest())
			.andExpect(jsonPath("$.code").value("INVALID_REQUEST"));

		assertThat(allLogs()).isEmpty();
	}

	@ParameterizedTest
	@ValueSource(strings = { "\"startPage\":5", "\"endPage\":5", "\"startPage\":5,\"endPage\":5" })
	void 쪽수는_하나만_보내도_되고_같아도_된다(String pages) throws Exception {
		Long me = member("log-one-page");
		long[] book = activeBook(me, 924000014L, "READING");

		postLog(me, book[1], today(), pages).andExpect(status().isCreated());
	}

	@Test
	void 메모는_1000자까지_되고_1001자는_400() throws Exception {
		Long me = member("log-memo");
		long[] book = activeBook(me, 924000015L, "READING");

		postLog(me, book[1], today(), "\"memo\":\"" + "가".repeat(1001) + "\"").andExpect(status().isBadRequest())
			.andExpect(jsonPath("$.code").value("INVALID_REQUEST"));
		assertThat(allLogs()).isEmpty();

		postLog(me, book[1], today(), "\"memo\":\"" + "가".repeat(1000) + "\"").andExpect(status().isCreated());
		assertThat((String) logsOfCycle(book[0]).get(0).get("memo")).hasSize(1000);
	}

	@ParameterizedTest
	@ValueSource(strings = { "", " ", "   \\n\\t " })
	void 빈_메모나_공백뿐인_메모는_null로_저장된다(String memo) throws Exception {
		Long me = member("log-blank-memo");
		long[] book = activeBook(me, 924000016L, "READING");

		postLog(me, book[1], today(), "\"memo\":\"" + memo + "\"").andExpect(status().isCreated())
			.andExpect(jsonPath("$.memo").doesNotExist());

		assertThat(logsOfCycle(book[0]).get(0).get("memo")).isNull();
	}

	@ParameterizedTest
	@ValueSource(strings = { "{}", "{\"userBookId\":1}", "{\"readDate\":\"2026-11-10\"}",
			"{\"userBookId\":1,\"readDate\":\"2026-13-01\"}", "" })
	void 책이나_날짜가_없거나_형식이_틀리면_400(String json) throws Exception {
		Long me = member("log-bad-body");

		postLog(me, json).andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("INVALID_REQUEST"));
	}

	// --- current_page ---

	@Test
	void endPage가_현재_쪽수보다_크면_갱신하고_작으면_유지한다() throws Exception {
		Long me = member("log-current-page");
		long id = userBook(me, 924000017L, "READING");
		long cycleId = cycle(id, me, 1, LocalDate.of(2026, 11, 3), null, null, 50);

		postLog(me, id, LocalDate.of(2026, 11, 10), "\"endPage\":80").andExpect(status().isCreated());
		assertThat(integer(cycleRow(cycleId).get("current_page"))).isEqualTo(80);

		postLog(me, id, LocalDate.of(2026, 11, 11), "\"endPage\":30").andExpect(status().isCreated());
		assertThat(integer(cycleRow(cycleId).get("current_page"))).isEqualTo(80);

		// startPage만 있으면 건드리지 않는다
		postLog(me, id, LocalDate.of(2026, 11, 12), "\"startPage\":200").andExpect(status().isCreated());
		assertThat(integer(cycleRow(cycleId).get("current_page"))).isEqualTo(80);
	}

	@Test
	void 수정한_endPage가_더_크면_current_page를_올리고_줄이거나_지워도_내리지_않는다() throws Exception {
		Long me = member("log-patch-page");
		long id = userBook(me, 924000018L, "READING");
		long cycleId = cycle(id, me, 1, LocalDate.of(2026, 11, 3), null, null, 50);
		long logId = log(cycleId, me, LocalDate.of(2026, 11, 10), 1, 50, null);

		patchLog(me, logId, "{\"startPage\":1,\"endPage\":120}").andExpect(status().isOk());
		assertThat(integer(cycleRow(cycleId).get("current_page"))).isEqualTo(120);

		patchLog(me, logId, "{\"startPage\":1,\"endPage\":60}").andExpect(status().isOk());
		assertThat(integer(cycleRow(cycleId).get("current_page"))).isEqualTo(120);

		deleteLog(me, logId).andExpect(status().isNoContent());
		assertThat(integer(cycleRow(cycleId).get("current_page"))).isEqualTo(120);
	}

	// --- 수정 ---

	@Test
	void 내_기록을_수정하면_200이고_세_필드가_전체_교체되며_날짜와_회독은_그대로다() throws Exception {
		Long me = member("log-patch");
		long[] book = activeBook(me, 924000019L, "READING");
		long logId = log(book[0], me, LocalDate.of(2026, 11, 10), 1, 30, "처음 메모");

		patchLog(me, logId, "{\"startPage\":5,\"endPage\":40,\"memo\":\"고친 메모\"}").andExpect(status().isOk())
			.andExpect(jsonPath("$.logId").value(logId))
			.andExpect(jsonPath("$.userBookId").value(book[1]))
			.andExpect(jsonPath("$.cycleNo").value(1))
			.andExpect(jsonPath("$.readDate").value("2026-11-10"))
			.andExpect(jsonPath("$.startPage").value(5))
			.andExpect(jsonPath("$.endPage").value(40))
			.andExpect(jsonPath("$.memo").value("고친 메모"));

		// 보내지 않은 필드는 지운다 (전체 교체). 요청에 날짜·책을 넣어도 무시된다
		patchLog(me, logId, "{\"endPage\":45,\"readDate\":\"2026-11-01\",\"userBookId\":999}")
			.andExpect(status().isOk())
			.andExpect(jsonPath("$.startPage").doesNotExist())
			.andExpect(jsonPath("$.memo").doesNotExist())
			.andExpect(jsonPath("$.readDate").value("2026-11-10"));

		Map<String, Object> row = logsOfCycle(book[0]).get(0);
		assertThat(row.get("start_page")).isNull();
		assertThat(integer(row.get("end_page"))).isEqualTo(45);
		assertThat(row.get("memo")).isNull();
		assertThat(date(row.get("read_date"))).isEqualTo(LocalDate.of(2026, 11, 10));
		assertThat(id(row.get("cycle_id"))).isEqualTo(book[0]);
	}

	@Test
	void 수정도_쪽수_메모_검증을_하고_공백_메모는_null이_된다() throws Exception {
		Long me = member("log-patch-validate");
		long[] book = activeBook(me, 924000020L, "READING");
		long logId = log(book[0], me, LocalDate.of(2026, 11, 10), 1, 30, "메모");
		List<Map<String, Object>> before = allLogs();

		patchLog(me, logId, "{\"startPage\":0}").andExpect(status().isBadRequest());
		patchLog(me, logId, "{\"startPage\":31,\"endPage\":30}").andExpect(status().isBadRequest());
		patchLog(me, logId, "{\"memo\":\"" + "가".repeat(1001) + "\"}").andExpect(status().isBadRequest());
		assertThat(allLogs()).isEqualTo(before);

		patchLog(me, logId, "{\"startPage\":1,\"endPage\":30,\"memo\":\"  \"}").andExpect(status().isOk())
			.andExpect(jsonPath("$.memo").doesNotExist());
		assertThat(allLogs().get(0).get("memo")).isNull();
	}

	@Test
	void 끝난_회독의_기록도_수정하고_삭제할_수_있다() throws Exception {
		Long me = member("log-done-edit");
		long id = userBook(me, 924000021L, "DONE");
		long cycleId = cycle(id, me, 1, LocalDate.of(2026, 11, 3), LocalDate.of(2026, 11, 20), "DAY", null);
		long a = log(cycleId, me, LocalDate.of(2026, 11, 10), null, null, "옛 메모");
		long b = log(cycleId, me, LocalDate.of(2026, 11, 11), null, null, null);

		patchLog(me, a, "{\"memo\":\"고친 옛 메모\"}").andExpect(status().isOk())
			.andExpect(jsonPath("$.memo").value("고친 옛 메모"));
		deleteLog(me, b).andExpect(status().isNoContent());

		List<Map<String, Object>> logs = logsOfCycle(cycleId);
		assertThat(logs).hasSize(1);
		assertThat(logs.get(0).get("memo")).isEqualTo("고친 옛 메모");
	}

	// --- 삭제 ---

	@Test
	void 내_기록을_삭제하면_204이고_그_행만_사라진다() throws Exception {
		Long me = member("log-delete");
		long[] book = activeBook(me, 924000022L, "READING");
		long a = log(book[0], me, LocalDate.of(2026, 11, 10), null, null, null);
		long b = log(book[0], me, LocalDate.of(2026, 11, 11), null, null, null);
		Map<String, Object> cycleBefore = cycleRow(book[0]);

		deleteLog(me, a).andExpect(status().isNoContent());

		assertThat(allLogs()).extracting(row -> id(row.get("id"))).containsExactly(b);
		assertThat(cycleRow(book[0])).isEqualTo(cycleBefore);

		// 같은 날 다시 기록할 수 있다
		postLog(me, book[1], LocalDate.of(2026, 11, 10)).andExpect(status().isCreated());
	}

	// --- 소유권 ---

	@Test
	void 남의_userBookId와_없는_userBookId로_기록하면_같은_404이고_DB_변화가_없다() throws Exception {
		Long owner = member("log-owner");
		Long intruder = member("log-intruder");
		long[] book = activeBook(owner, 924000023L, "READING");
		Map<String, Object> cycleBefore = cycleRow(book[0]);

		String forOther = postLog(intruder, book[1], LocalDate.of(2026, 11, 1)).andExpect(status().isNotFound())
			.andExpect(jsonPath("$.code").value("NOT_FOUND"))
			.andReturn()
			.getResponse()
			.getContentAsString(StandardCharsets.UTF_8);
		String forMissing = postLog(intruder, book[1] + 1_000_000, LocalDate.of(2026, 11, 1))
			.andExpect(status().isNotFound())
			.andReturn()
			.getResponse()
			.getContentAsString(StandardCharsets.UTF_8);

		assertThat(forMissing).isEqualTo(forOther);
		assertThat(allLogs()).isEmpty();
		assertThat(cycleRow(book[0])).isEqualTo(cycleBefore);
	}

	@Test
	void 남의_logId와_없는_logId는_수정_삭제_모두_같은_404이고_DB_변화가_없다() throws Exception {
		Long owner = member("log-owner2");
		Long intruder = member("log-intruder2");
		long[] book = activeBook(owner, 924000024L, "READING");
		long logId = log(book[0], owner, LocalDate.of(2026, 11, 10), 1, 30, "주인 메모");
		long missing = logId + 1_000_000;
		List<Map<String, Object>> before = allLogs();
		Map<String, Object> cycleBefore = cycleRow(book[0]);
		String body = "{\"startPage\":1,\"endPage\":999,\"memo\":\"남이 고침\"}";

		String patchOther = patchLog(intruder, logId, body).andExpect(status().isNotFound())
			.andExpect(jsonPath("$.code").value("NOT_FOUND"))
			.andReturn()
			.getResponse()
			.getContentAsString(StandardCharsets.UTF_8);
		String patchMissing = patchLog(intruder, missing, body).andExpect(status().isNotFound())
			.andReturn()
			.getResponse()
			.getContentAsString(StandardCharsets.UTF_8);
		String deleteOther = deleteLog(intruder, logId).andExpect(status().isNotFound())
			.andReturn()
			.getResponse()
			.getContentAsString(StandardCharsets.UTF_8);
		String deleteMissing = deleteLog(intruder, missing).andExpect(status().isNotFound())
			.andReturn()
			.getResponse()
			.getContentAsString(StandardCharsets.UTF_8);

		assertThat(patchMissing).isEqualTo(patchOther);
		assertThat(deleteOther).isEqualTo(patchOther);
		assertThat(deleteMissing).isEqualTo(patchOther);
		assertThat(allLogs()).isEqualTo(before);
		assertThat(cycleRow(book[0])).isEqualTo(cycleBefore);
	}

	// --- 보안 ---

	@Test
	void 로그인_없이_기록_수정_삭제하면_401() throws Exception {
		Long me = member("log-no-login");
		long[] book = activeBook(me, 924000025L, "READING");
		long logId = log(book[0], me, LocalDate.of(2026, 11, 10), null, null, "메모");
		List<Map<String, Object>> before = allLogs();
		Cookie xsrf = mockMvc.perform(get("/api/me")).andReturn().getResponse().getCookie(CSRF_COOKIE);
		assertThat(xsrf).isNotNull();

		mockMvc
			.perform(post(PATH).cookie(xsrf)
				.header(CSRF_HEADER, xsrf.getValue())
				.contentType(MediaType.APPLICATION_JSON)
				.content("{\"userBookId\":" + book[1] + ",\"readDate\":\"2026-11-11\"}"))
			.andExpect(status().isUnauthorized())
			.andExpect(jsonPath("$.code").value("UNAUTHORIZED"));
		mockMvc
			.perform(patch(PATH + "/" + logId).cookie(xsrf)
				.header(CSRF_HEADER, xsrf.getValue())
				.contentType(MediaType.APPLICATION_JSON)
				.content("{\"memo\":\"x\"}"))
			.andExpect(status().isUnauthorized());
		mockMvc.perform(delete(PATH + "/" + logId).cookie(xsrf).header(CSRF_HEADER, xsrf.getValue()))
			.andExpect(status().isUnauthorized());

		assertThat(allLogs()).isEqualTo(before);
	}

	@Test
	void CSRF_토큰_없이_기록_수정_삭제하면_403() throws Exception {
		Long me = member("log-no-csrf");
		long[] book = activeBook(me, 924000026L, "READING");
		long logId = log(book[0], me, LocalDate.of(2026, 11, 10), null, null, "메모");
		List<Map<String, Object>> before = allLogs();

		mockMvc
			.perform(post(PATH).with(login(me))
				.contentType(MediaType.APPLICATION_JSON)
				.content("{\"userBookId\":" + book[1] + ",\"readDate\":\"2026-11-11\"}"))
			.andExpect(status().isForbidden())
			.andExpect(jsonPath("$.code").value("INVALID_CSRF_TOKEN"));
		mockMvc
			.perform(patch(PATH + "/" + logId).with(login(me))
				.contentType(MediaType.APPLICATION_JSON)
				.content("{\"memo\":\"x\"}"))
			.andExpect(status().isForbidden());
		mockMvc.perform(delete(PATH + "/" + logId).with(login(me))).andExpect(status().isForbidden());

		assertThat(allLogs()).isEqualTo(before);
	}


	// --- 기록하면서 완독 (#94) ---

	private String bookStatus(long userBookId) {
		return jdbcTemplate.queryForObject("SELECT status FROM user_book WHERE id = ?", String.class, userBookId);
	}

	@Test
	void 완독과_함께_기록하면_기록_1행과_DONE이고_완독일은_기록_날짜다() throws Exception {
		Long me = member("finish-basic");
		long[] book = activeBook(me, 924100001L, "READING");
		LocalDate yesterday = today().minusDays(1);

		postLog(me, book[1], yesterday, "\"endPage\":320,\"finished\":true").andExpect(status().isCreated())
			.andExpect(jsonPath("$.readDate").value(yesterday.toString()))
			.andExpect(jsonPath("$.cycleNo").value(1));

		assertThat(logsOfCycle(book[0])).hasSize(1);
		assertThat(bookStatus(book[1])).isEqualTo("DONE");
		Map<String, Object> cycle = cycleRow(book[0]);
		// 오늘이 아니라 기록 날짜가 완독일 (2026 책장의 월 칸)
		assertThat(date(cycle.get("finished_at"))).isEqualTo(yesterday);
		assertThat(cycle.get("finished_precision")).isEqualTo("DAY");
		assertThat(integer(cycle.get("current_page"))).isEqualTo(320);
	}

	@ParameterizedTest
	@ValueSource(strings = { "", ",\"finished\":false", ",\"finished\":null" })
	void finished를_보내지_않거나_false면_기존처럼_READING이고_완독일이_없다(String extra) throws Exception {
		Long me = member("finish-off-" + extra.length());
		long[] book = activeBook(me, 924100100L + extra.length(), "READING");

		postLog(me, "{\"userBookId\":" + book[1] + ",\"readDate\":\"" + today() + "\"" + extra + "}")
			.andExpect(status().isCreated());

		assertThat(bookStatus(book[1])).isEqualTo("READING");
		assertThat(cycleRow(book[0]).get("finished_at")).isNull();
	}

	@Test
	void PAUSED_책도_기록과_함께면_완독된다() throws Exception {
		Long me = member("finish-paused");
		long[] book = activeBook(me, 924100010L, "PAUSED");

		postLog(me, book[1], today(), "\"finished\":true").andExpect(status().isCreated());

		assertThat(bookStatus(book[1])).isEqualTo("DONE");
		assertThat(date(cycleRow(book[0]).get("finished_at"))).isEqualTo(today());
	}

	@Test
	void 같은_회독에_더_뒤_날짜_기록이_있으면_409_FINISH_BEFORE_LAST_LOG이고_아무것도_바뀌지_않는다() throws Exception {
		Long me = member("finish-before-last");
		long[] book = activeBook(me, 924100011L, "READING");
		LocalDate last = today().minusDays(1);
		log(book[0], me, last, null, null, null);

		postLog(me, book[1], today().minusDays(3), "\"finished\":true").andExpect(status().isConflict())
			.andExpect(jsonPath("$.code").value("FINISH_BEFORE_LAST_LOG"));

		// 기록 INSERT 전에 거절해서 롤백할 것도 없다. 기존 기록 1행 그대로
		assertThat(logsOfCycle(book[0])).hasSize(1);
		assertThat(bookStatus(book[1])).isEqualTo("READING");
		assertThat(cycleRow(book[0]).get("finished_at")).isNull();
	}

	@Test
	void 마지막_기록보다_뒤_날짜면_완독된다() throws Exception {
		Long me = member("finish-after-last");
		long[] book = activeBook(me, 924100012L, "READING");
		log(book[0], me, today().minusDays(2), null, null, null);

		postLog(me, book[1], today(), "\"finished\":true").andExpect(status().isCreated());

		assertThat(logsOfCycle(book[0])).hasSize(2);
		assertThat(bookStatus(book[1])).isEqualTo("DONE");
	}

	@Test
	void 같은_날_기록이_이미_있으면_409_LOG_ALREADY_EXISTS이고_완독되지_않는다() throws Exception {
		Long me = member("finish-duplicate");
		long[] book = activeBook(me, 924100013L, "READING");
		log(book[0], me, today(), null, null, null);

		postLog(me, book[1], today(), "\"finished\":true").andExpect(status().isConflict())
			.andExpect(jsonPath("$.code").value("LOG_ALREADY_EXISTS"));

		assertThat(logsOfCycle(book[0])).hasSize(1);
		assertThat(bookStatus(book[1])).isEqualTo("READING");
		assertThat(cycleRow(book[0]).get("finished_at")).isNull();
	}

	@Test
	void 미래_날짜면_400이고_완독되지_않는다() throws Exception {
		Long me = member("finish-future");
		long[] book = activeBook(me, 924100014L, "READING");

		postLog(me, book[1], today().plusDays(1), "\"finished\":true").andExpect(status().isBadRequest())
			.andExpect(jsonPath("$.code").value("FUTURE_READ_DATE"));

		assertThat(logsOfCycle(book[0])).isEmpty();
		assertThat(bookStatus(book[1])).isEqualTo("READING");
	}

	@ParameterizedTest
	@ValueSource(strings = { "WISH", "DONE" })
	void WISH_DONE_책은_완독과_함께여도_409_INVALID_LOG_STATUS(String bookStatus) throws Exception {
		Long me = member("finish-invalid-" + bookStatus);
		long id = userBook(me, "WISH".equals(bookStatus) ? 924100015L : 924100016L, bookStatus);
		if ("DONE".equals(bookStatus)) {
			cycle(id, me, 1, LocalDate.of(2026, 11, 3), LocalDate.of(2026, 11, 20), "DAY", null);
		}

		postLog(me, id, today(), "\"finished\":true").andExpect(status().isConflict())
			.andExpect(jsonPath("$.code").value("INVALID_LOG_STATUS"));

		assertThat(allLogs()).isEmpty();
		assertThat(bookStatus(id)).isEqualTo(bookStatus);
	}

	@Test
	void 남의_책에_완독과_함께_기록하면_404이고_그_책은_바뀌지_않는다() throws Exception {
		Long owner = member("finish-owner");
		Long other = member("finish-other");
		long[] book = activeBook(owner, 924100017L, "READING");

		postLog(other, book[1], today(), "\"finished\":true").andExpect(status().isNotFound())
			.andExpect(jsonPath("$.code").value("NOT_FOUND"));

		assertThat(allLogs()).isEmpty();
		assertThat(bookStatus(book[1])).isEqualTo("READING");
		assertThat(cycleRow(book[0]).get("finished_at")).isNull();
	}

	@Test
	void 회독_시작일보다_이른_날에_완독하면_시작일도_당겨지고_완독일은_그_날이다() throws Exception {
		// 리뷰 반영: 원자적 UPDATE(started_at·current_page) 뒤에 같은 트랜잭션에서 회독 엔티티(완독)를 바꾸는 경로.
		// @DynamicUpdate가 빠지면 엔티티의 옛 started_at(11-03)·current_page(null)로 덮어써 이 테스트가 실패한다
		Long me = member("finish-pull-start");
		long[] book = activeBook(me, 924100019L, "READING");
		LocalDate day = LocalDate.of(2026, 10, 28);

		postLog(me, book[1], day, "\"endPage\":50,\"finished\":true").andExpect(status().isCreated());

		Map<String, Object> cycle = cycleRow(book[0]);
		assertThat(date(cycle.get("started_at"))).isEqualTo(day);
		assertThat(date(cycle.get("finished_at"))).isEqualTo(day);
		assertThat(cycle.get("finished_precision")).isEqualTo("DAY");
		assertThat(integer(cycle.get("current_page"))).isEqualTo(50);
		assertThat(bookStatus(book[1])).isEqualTo("DONE");
	}

	@Test
	void 재독_회독_2에서_완독하면_회독_2만_완독되고_마지막_기록은_회독_2_안에서만_본다() throws Exception {
		Long me = member("finish-cycle2");
		long id = userBook(me, 924100020L, "READING");
		LocalDate firstFinished = LocalDate.of(2026, 11, 20);
		long cycle1 = cycle(id, me, 1, LocalDate.of(2026, 11, 3), firstFinished, "DAY", null);
		long cycle2 = cycle(id, me, 2, LocalDate.of(2026, 11, 21), null, null, null);
		// 회독 범위 확인용: 회독 1에 회독 2 완독일보다 뒤 날짜 기록을 둔다 (정상 흐름에서는 생기지 않는 데이터).
		// 마지막 기록을 책 전체에서 찾으면 409가 나므로, 회독 안에서만 보는지 확인된다
		log(cycle1, me, LocalDate.of(2026, 11, 26), null, null, null);
		LocalDate day = LocalDate.of(2026, 11, 24);

		postLog(me, id, day, "\"finished\":true").andExpect(status().isCreated())
			.andExpect(jsonPath("$.cycleNo").value(2));

		assertThat(bookStatus(id)).isEqualTo("DONE");
		assertThat(date(cycleRow(cycle2).get("finished_at"))).isEqualTo(day);
		assertThat(date(cycleRow(cycle1).get("finished_at"))).isEqualTo(firstFinished);
		assertThat(logsOfCycle(cycle2)).hasSize(1);
	}

	@Test
	void 완독한_뒤_다시_읽기하면_회독_2는_완독일부터_기록할_수_있다() throws Exception {
		Long me = member("finish-reread");
		long[] book = activeBook(me, 924100018L, "READING");
		LocalDate finishedOn = today().minusDays(2);
		postLog(me, book[1], finishedOn, "\"finished\":true").andExpect(status().isCreated());

		// 재독 (POST /reread) 후 완독일 하루 전은 400, 완독일부터는 회독 2에 붙는다 (기존 이전 회독 규칙과 맞물림)
		Cookie xsrf = csrfCookie(me);
		mockMvc.perform(post("/api/me/books/" + book[1] + "/reread").with(login(me))
			.cookie(xsrf)
			.header(CSRF_HEADER, xsrf.getValue())).andExpect(status().isOk());
		postLog(me, book[1], finishedOn.minusDays(1)).andExpect(status().isBadRequest())
			.andExpect(jsonPath("$.code").value("READ_DATE_BEFORE_PREVIOUS_CYCLE"));
		postLog(me, book[1], finishedOn).andExpect(status().isCreated()).andExpect(jsonPath("$.cycleNo").value(2));
	}

}
