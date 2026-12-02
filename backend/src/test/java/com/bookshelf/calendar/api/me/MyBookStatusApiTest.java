package com.bookshelf.calendar.api.me;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.BDDMockito.given;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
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
import com.bookshelf.calendar.external.booksearch.BookSummary;
import jakarta.servlet.http.Cookie;
import java.nio.charset.StandardCharsets;
import java.sql.Date;
import java.time.Clock;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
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
 * PATCH /api/me/books/{userBookId}: 상태 전이 (기획서 4.2)와 READING으로 담을 때 회독 1 생성 (#13 보완).
 * "오늘"은 Clock 빈(Asia/Seoul)으로 정한다. Clock을 가짜로 바꾸면 컨텍스트가 갈라지므로, 요청 전후의 오늘 사이인지로 검증한다
 * (자정에 걸쳐 실행돼도 깨지지 않는다).
 * CSRF는 MyBookApiTest와 같이 GET으로 받은 XSRF-TOKEN 쿠키 값을 헤더로 보낸다 (csrf() 헬퍼 미사용).
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
class MyBookStatusApiTest {

	private static final String PATH = "/api/me/books";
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
		// FK 순서: reading_cycle -> user_book -> book -> users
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

	private long cycle(long userBookId, Long memberId, int cycleNo, LocalDate startedAt) {
		Map<String, Object> values = new HashMap<>();
		values.put("user_book_id", userBookId);
		values.put("user_id", memberId);
		values.put("cycle_no", cycleNo);
		values.put("started_at", startedAt);
		return insert("reading_cycle", values);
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

	/** 로그인 + CSRF 쿠키·헤더를 갖춘 PATCH */
	private ResultActions change(Long memberId, long userBookId, String json) throws Exception {
		Cookie xsrf = csrfCookie(memberId);
		return mockMvc.perform(patch(PATH + "/" + userBookId).with(login(memberId))
			.cookie(xsrf)
			.header(CSRF_HEADER, xsrf.getValue())
			.contentType(MediaType.APPLICATION_JSON)
			.content(json));
	}

	private ResultActions changeTo(Long memberId, long userBookId, String status) throws Exception {
		return change(memberId, userBookId, "{\"status\":\"" + status + "\"}");
	}

	private String statusOf(long userBookId) {
		return jdbcTemplate.queryForObject("SELECT status FROM user_book WHERE id = ?", String.class, userBookId);
	}

	private List<Map<String, Object>> cycles(long userBookId) {
		return jdbcTemplate.queryForList("SELECT * FROM reading_cycle WHERE user_book_id = ? ORDER BY cycle_no",
				userBookId);
	}

	private static LocalDate date(Object value) {
		return (value == null) ? null : ((Date) value).toLocalDate();
	}

	/** 요청 전후의 KST 오늘 사이인지 (자정 경계에 걸쳐도 통과) */
	private void assertToday(LocalDate actual, LocalDate before, LocalDate after) {
		assertThat(actual).isNotNull();
		assertThat(actual).isBetween(before, after);
	}

	// --- 허용된 전이 ---

	@Test
	void WISH에서_READING으로_바꾸면_회독_1이_오늘_시작으로_생긴다() throws Exception {
		Long me = member("wish-reading");
		long id = userBook(me, 917000001L, "WISH");

		LocalDate before = LocalDate.now(clock);
		String body = changeTo(me, id, "READING").andExpect(status().isOk())
			.andExpect(jsonPath("$.userBookId").value(id))
			.andExpect(jsonPath("$.status").value("READING"))
			.andExpect(jsonPath("$.currentCycle.cycleNo").value(1))
			.andExpect(jsonPath("$.currentCycle.finishedAt").doesNotExist())
			.andReturn()
			.getResponse()
			.getContentAsString(StandardCharsets.UTF_8);
		LocalDate after = LocalDate.now(clock);

		// 책 정보는 넣지 않는다 (PATCH에서 YES24를 부르지 않음)
		Map<String, Object> json = jsonMapper.readValue(body, new TypeReference<>() {
		});
		assertThat(json).containsOnlyKeys("userBookId", "status", "currentCycle");
		verify(bookSearchClient, never()).findByItemId(anyLong());

		assertThat(statusOf(id)).isEqualTo("READING");
		List<Map<String, Object>> cycles = cycles(id);
		assertThat(cycles).hasSize(1);
		assertThat(((Number) cycles.get(0).get("cycle_no")).intValue()).isEqualTo(1);
		assertThat(((Number) cycles.get(0).get("user_id")).longValue()).isEqualTo(me);
		assertToday(date(cycles.get(0).get("started_at")), before, after);
		assertThat(cycles.get(0).get("finished_at")).isNull();
		assertThat(cycles.get(0).get("finished_precision")).isNull();
		@SuppressWarnings("unchecked")
		Map<String, Object> currentCycle = (Map<String, Object>) json.get("currentCycle");
		assertThat(currentCycle.get("startedAt")).isEqualTo(date(cycles.get(0).get("started_at")).toString());
	}

	@Test
	void READING에서_PAUSED로_PAUSED에서_READING으로_바꿔도_같은_회독_1개다() throws Exception {
		Long me = member("reading-paused");
		long id = userBook(me, 917000002L, "READING");
		long cycleId = cycle(id, me, 1, LocalDate.of(2026, 11, 3));

		changeTo(me, id, "PAUSED").andExpect(status().isOk())
			.andExpect(jsonPath("$.status").value("PAUSED"))
			.andExpect(jsonPath("$.currentCycle.cycleNo").value(1))
			.andExpect(jsonPath("$.currentCycle.startedAt").value("2026-11-03"));
		assertThat(statusOf(id)).isEqualTo("PAUSED");

		changeTo(me, id, "READING").andExpect(status().isOk())
			.andExpect(jsonPath("$.status").value("READING"))
			.andExpect(jsonPath("$.currentCycle.startedAt").value("2026-11-03"));
		assertThat(statusOf(id)).isEqualTo("READING");

		List<Map<String, Object>> cycles = cycles(id);
		assertThat(cycles).hasSize(1);
		assertThat(((Number) cycles.get(0).get("id")).longValue()).isEqualTo(cycleId);
		assertThat(date(cycles.get(0).get("started_at"))).isEqualTo(LocalDate.of(2026, 11, 3));
		assertThat(cycles.get(0).get("finished_at")).isNull();
	}

	@Test
	void READING에서_DONE으로_바꾸면_현재_회독의_finished_at이_오늘_DAY다() throws Exception {
		Long me = member("reading-done");
		long id = userBook(me, 917000003L, "READING");
		cycle(id, me, 1, LocalDate.of(2026, 11, 3));

		LocalDate before = LocalDate.now(clock);
		changeTo(me, id, "DONE").andExpect(status().isOk())
			.andExpect(jsonPath("$.status").value("DONE"))
			.andExpect(jsonPath("$.currentCycle.cycleNo").value(1))
			.andExpect(jsonPath("$.currentCycle.finishedPrecision").value("DAY"));
		LocalDate after = LocalDate.now(clock);

		assertThat(statusOf(id)).isEqualTo("DONE");
		List<Map<String, Object>> cycles = cycles(id);
		assertThat(cycles).hasSize(1);
		assertThat(date(cycles.get(0).get("started_at"))).isEqualTo(LocalDate.of(2026, 11, 3));
		assertToday(date(cycles.get(0).get("finished_at")), before, after);
		assertThat(cycles.get(0).get("finished_precision")).isEqualTo("DAY");
	}

	// --- 허용 안 된 전이 ---

	@ParameterizedTest
	@CsvSource({ "WISH,DONE", "WISH,PAUSED", "WISH,WISH", "DONE,READING", "DONE,WISH", "DONE,PAUSED", "DONE,DONE",
			"PAUSED,DONE", "PAUSED,WISH", "PAUSED,PAUSED", "READING,WISH", "READING,READING" })
	void 허용_안_된_전이는_409이고_DB_변화가_없다(String from, String to) throws Exception {
		Long me = member("invalid-" + from + "-" + to);
		long id = userBook(me, 917000010L, from);
		if (!from.equals("WISH")) {
			cycle(id, me, 1, LocalDate.of(2026, 11, 3));
		}
		List<Map<String, Object>> cyclesBefore = cycles(id);

		changeTo(me, id, to).andExpect(status().isConflict())
			.andExpect(jsonPath("$.status").value(409))
			.andExpect(jsonPath("$.code").value("INVALID_STATUS_TRANSITION"));

		assertThat(statusOf(id)).isEqualTo(from);
		assertThat(cycles(id)).isEqualTo(cyclesBefore);
	}

	// --- 소유권 ---

	@Test
	void 다른_사용자의_userBookId는_404이고_상태가_바뀌지_않는다() throws Exception {
		Long owner = member("owner");
		Long intruder = member("intruder");
		long id = userBook(owner, 917000020L, "WISH");

		String forOther = changeTo(intruder, id, "READING").andExpect(status().isNotFound())
			.andExpect(jsonPath("$.code").value("NOT_FOUND"))
			.andReturn()
			.getResponse()
			.getContentAsString(StandardCharsets.UTF_8);

		assertThat(statusOf(id)).isEqualTo("WISH");
		assertThat(cycles(id)).isEmpty();

		// 없는 id와 응답이 같다 (존재 여부를 드러내지 않음)
		long missing = id + 1_000_000;
		String forMissing = changeTo(intruder, missing, "READING").andExpect(status().isNotFound())
			.andReturn()
			.getResponse()
			.getContentAsString(StandardCharsets.UTF_8);
		assertThat(forMissing).isEqualTo(forOther);
	}

	// --- 요청 값 ---

	@ParameterizedTest
	@ValueSource(strings = { "{}", "{\"status\":null}", "{\"status\":\"FOO\"}", "" })
	void status가_없거나_잘못되면_400(String json) throws Exception {
		Long me = member("bad-body");
		long id = userBook(me, 917000030L, "WISH");

		change(me, id, json).andExpect(status().isBadRequest())
			.andExpect(jsonPath("$.code").value("INVALID_REQUEST"));

		assertThat(statusOf(id)).isEqualTo("WISH");
	}

	// --- 보안 ---

	@Test
	void 로그인_없이_바꾸면_401() throws Exception {
		Long me = member("no-login");
		long id = userBook(me, 917000040L, "WISH");
		Cookie xsrf = mockMvc.perform(get("/api/me")).andReturn().getResponse().getCookie(CSRF_COOKIE);
		assertThat(xsrf).isNotNull();

		mockMvc.perform(patch(PATH + "/" + id).cookie(xsrf)
			.header(CSRF_HEADER, xsrf.getValue())
			.contentType(MediaType.APPLICATION_JSON)
			.content("{\"status\":\"READING\"}"))
			.andExpect(status().isUnauthorized())
			.andExpect(jsonPath("$.code").value("UNAUTHORIZED"));

		assertThat(statusOf(id)).isEqualTo("WISH");
	}

	@Test
	void CSRF_토큰_없이_바꾸면_403() throws Exception {
		Long me = member("no-csrf");
		long id = userBook(me, 917000041L, "WISH");

		mockMvc.perform(patch(PATH + "/" + id).with(login(me))
			.contentType(MediaType.APPLICATION_JSON)
			.content("{\"status\":\"READING\"}"))
			.andExpect(status().isForbidden())
			.andExpect(jsonPath("$.code").value("INVALID_CSRF_TOKEN"));

		assertThat(statusOf(id)).isEqualTo("WISH");
		assertThat(cycles(id)).isEmpty();
	}

	// --- #13 보완: READING으로 담기 ---

	private ResultActions add(Long memberId, String json) throws Exception {
		Cookie xsrf = csrfCookie(memberId);
		return mockMvc.perform(post(PATH).with(login(memberId))
			.cookie(xsrf)
			.header(CSRF_HEADER, xsrf.getValue())
			.contentType(MediaType.APPLICATION_JSON)
			.content(json));
	}

	private static BookSummary book(long itemId) {
		return new BookSummary(itemId, "978" + String.format("%010d", itemId), "샘플 도서", null, null, null,
				LocalDate.of(2026, 1, 1), null, null, null, null, null, null, null,
				"https://www.yes24.com/product/goods/" + itemId);
	}

	@Test
	void READING으로_담으면_회독_1이_오늘_시작으로_생긴다() throws Exception {
		Long me = member("add-reading");
		given(bookSearchClient.findByItemId(917000050L)).willReturn(Optional.of(book(917000050L)));

		LocalDate before = LocalDate.now(clock);
		long id = ((Number) jsonMapper
			.readValue(add(me, "{\"itemId\":917000050,\"status\":\"READING\"}").andExpect(status().isCreated())
				.andReturn()
				.getResponse()
				.getContentAsString(StandardCharsets.UTF_8), new TypeReference<Map<String, Object>>() {
				})
			.get("userBookId")).longValue();
		LocalDate after = LocalDate.now(clock);

		List<Map<String, Object>> cycles = cycles(id);
		assertThat(cycles).hasSize(1);
		assertThat(((Number) cycles.get(0).get("cycle_no")).intValue()).isEqualTo(1);
		assertThat(((Number) cycles.get(0).get("user_id")).longValue()).isEqualTo(me);
		assertToday(date(cycles.get(0).get("started_at")), before, after);
		assertThat(cycles.get(0).get("finished_at")).isNull();
	}

	@Test
	void WISH로_담으면_회독이_없다() throws Exception {
		Long me = member("add-wish");
		given(bookSearchClient.findByItemId(917000051L)).willReturn(Optional.of(book(917000051L)));

		add(me, "{\"itemId\":917000051}").andExpect(status().isCreated());

		assertThat(jdbcTemplate.queryForObject("SELECT COUNT(*) FROM reading_cycle", Integer.class)).isZero();
	}

}
