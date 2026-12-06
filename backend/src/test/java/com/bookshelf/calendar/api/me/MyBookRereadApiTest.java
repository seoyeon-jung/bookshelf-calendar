package com.bookshelf.calendar.api.me;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.anyLong;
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
 * POST /api/me/books/{userBookId}/reread: 재독 (기획서 4.2, #20). DONE일 때만 READING으로 바꾸고 새 회독을 만든다.
 * "오늘"은 요청 전후의 KST 오늘 사이인지로 검증한다 (MyBookStatusApiTest와 같음).
 * CSRF는 GET으로 받은 XSRF-TOKEN 쿠키 값을 헤더로 보낸다 (csrf() 헬퍼 미사용).
 * 테스트 구성(@MockitoBean BookSearchClient 하나)은 다른 API 테스트와 같게 두어 컨텍스트를 공유한다.
 * BookInfoService 캐시가 컨텍스트에서 공유되므로 itemId는 921xxxxxx를 쓴다.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
class MyBookRereadApiTest {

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

	private void cycle(long userBookId, Long memberId, int cycleNo, LocalDate startedAt, LocalDate finishedAt,
			String precision) {
		Map<String, Object> values = new HashMap<>();
		values.put("user_book_id", userBookId);
		values.put("user_id", memberId);
		values.put("cycle_no", cycleNo);
		values.put("started_at", startedAt);
		values.put("finished_at", finishedAt);
		values.put("finished_precision", precision);
		insert("reading_cycle", values);
	}

	/** 회독 1을 2026-11-03 시작, 2026-11-20 완독(DAY)으로 가진 DONE 책 */
	private long doneBook(Long memberId, long itemId) {
		long id = userBook(memberId, itemId, "DONE");
		cycle(id, memberId, 1, LocalDate.of(2026, 11, 3), LocalDate.of(2026, 11, 20), "DAY");
		return id;
	}

	/** READING n권 (각각 회독 1) */
	private void readingBooks(Long memberId, long firstItemId, int n) {
		for (int i = 0; i < n; i++) {
			long id = userBook(memberId, firstItemId + i, "READING");
			cycle(id, memberId, 1, LocalDate.of(2026, 11, 3), null, null);
		}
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

	/** 로그인 + CSRF 쿠키·헤더를 갖춘 재독 요청 */
	private ResultActions reread(Long memberId, long userBookId) throws Exception {
		Cookie xsrf = csrfCookie(memberId);
		return mockMvc.perform(post(PATH + "/" + userBookId + "/reread").with(login(memberId))
			.cookie(xsrf)
			.header(CSRF_HEADER, xsrf.getValue()));
	}

	private ResultActions changeTo(Long memberId, long userBookId, String status) throws Exception {
		Cookie xsrf = csrfCookie(memberId);
		return mockMvc.perform(patch(PATH + "/" + userBookId).with(login(memberId))
			.cookie(xsrf)
			.header(CSRF_HEADER, xsrf.getValue())
			.contentType(MediaType.APPLICATION_JSON)
			.content("{\"status\":\"" + status + "\"}"));
	}

	private String statusOf(long userBookId) {
		return jdbcTemplate.queryForObject("SELECT status FROM user_book WHERE id = ?", String.class, userBookId);
	}

	private List<Map<String, Object>> cycles(long userBookId) {
		return jdbcTemplate.queryForList("SELECT * FROM reading_cycle WHERE user_book_id = ? ORDER BY cycle_no",
				userBookId);
	}

	private int readingCount(Long memberId) {
		return jdbcTemplate.queryForObject("SELECT COUNT(*) FROM user_book WHERE user_id = ? AND status = 'READING'",
				Integer.class, memberId);
	}

	private static LocalDate date(Object value) {
		return (value == null) ? null : ((Date) value).toLocalDate();
	}

	private static int cycleNo(Map<String, Object> cycle) {
		return ((Number) cycle.get("cycle_no")).intValue();
	}

	// --- 재독 성공 ---

	@Test
	void DONE에서_재독하면_READING이_되고_회독_2가_오늘_시작으로_생기며_회독_1은_그대로다() throws Exception {
		Long me = member("reread-basic");
		long id = doneBook(me, 921000001L);
		Map<String, Object> firstBefore = cycles(id).get(0);

		LocalDate before = LocalDate.now(clock);
		String body = reread(me, id).andExpect(status().isOk())
			.andExpect(jsonPath("$.userBookId").value(id))
			.andExpect(jsonPath("$.status").value("READING"))
			.andExpect(jsonPath("$.currentCycle.cycleNo").value(2))
			.andExpect(jsonPath("$.currentCycle.finishedAt").doesNotExist())
			.andExpect(jsonPath("$.currentCycle.finishedPrecision").doesNotExist())
			.andReturn()
			.getResponse()
			.getContentAsString(StandardCharsets.UTF_8);
		LocalDate after = LocalDate.now(clock);

		// 책 정보는 넣지 않는다 (재독에서 YES24를 부르지 않음)
		Map<String, Object> json = jsonMapper.readValue(body, new TypeReference<>() {
		});
		assertThat(json).containsOnlyKeys("userBookId", "status", "currentCycle");
		verify(bookSearchClient, never()).findByItemId(anyLong());

		assertThat(statusOf(id)).isEqualTo("READING");
		List<Map<String, Object>> cycles = cycles(id);
		assertThat(cycles).hasSize(2);
		// 회독 1은 행 전체가 그대로 (started_at, finished_at, finished_precision 포함)
		assertThat(cycles.get(0)).isEqualTo(firstBefore);
		assertThat(date(cycles.get(0).get("finished_at"))).isEqualTo(LocalDate.of(2026, 11, 20));
		assertThat(cycles.get(0).get("finished_precision")).isEqualTo("DAY");
		// 회독 2
		Map<String, Object> second = cycles.get(1);
		assertThat(cycleNo(second)).isEqualTo(2);
		assertThat(((Number) second.get("user_id")).longValue()).isEqualTo(me);
		assertThat(date(second.get("started_at"))).isBetween(before, after);
		assertThat(second.get("finished_at")).isNull();
		assertThat(second.get("finished_precision")).isNull();
		@SuppressWarnings("unchecked")
		Map<String, Object> currentCycle = (Map<String, Object>) json.get("currentCycle");
		assertThat(currentCycle.get("startedAt")).isEqualTo(date(second.get("started_at")).toString());
	}

	@Test
	void 재독_완독_재독을_하면_회독_3이_되고_이전_회독은_모두_보존된다() throws Exception {
		Long me = member("reread-twice");
		long id = doneBook(me, 921000002L);

		reread(me, id).andExpect(status().isOk()).andExpect(jsonPath("$.currentCycle.cycleNo").value(2));
		changeTo(me, id, "DONE").andExpect(status().isOk()).andExpect(jsonPath("$.currentCycle.cycleNo").value(2));
		List<Map<String, Object>> twoCycles = cycles(id);

		reread(me, id).andExpect(status().isOk())
			.andExpect(jsonPath("$.status").value("READING"))
			.andExpect(jsonPath("$.currentCycle.cycleNo").value(3));

		assertThat(statusOf(id)).isEqualTo("READING");
		List<Map<String, Object>> cycles = cycles(id);
		assertThat(cycles).extracting(MyBookRereadApiTest::cycleNo).containsExactly(1, 2, 3);
		assertThat(cycles.subList(0, 2)).isEqualTo(twoCycles);
		assertThat(cycles.get(1).get("finished_at")).isNotNull();
		assertThat(cycles.get(1).get("finished_precision")).isEqualTo("DAY");
		assertThat(cycles.get(2).get("finished_at")).isNull();
	}

	@Test
	void 완독_정밀도가_MONTH인_회독이어도_재독할_수_있고_MONTH는_보존된다() throws Exception {
		Long me = member("reread-month");
		long id = userBook(me, 921000003L, "DONE");
		// 빠른 등록처럼 월만 아는 완독 (시작일 없음)
		cycle(id, me, 1, null, LocalDate.of(2026, 3, 1), "MONTH");
		Map<String, Object> firstBefore = cycles(id).get(0);

		reread(me, id).andExpect(status().isOk())
			.andExpect(jsonPath("$.status").value("READING"))
			.andExpect(jsonPath("$.currentCycle.cycleNo").value(2));

		List<Map<String, Object>> cycles = cycles(id);
		assertThat(cycles).hasSize(2);
		assertThat(cycles.get(0)).isEqualTo(firstBefore);
		assertThat(cycles.get(0).get("finished_precision")).isEqualTo("MONTH");
	}

	@Test
	void 재독_뒤_목록의_currentCycle은_새_회독을_가리킨다() throws Exception {
		Long me = member("reread-list");
		long id = doneBook(me, 921000004L);

		reread(me, id).andExpect(status().isOk());

		// BookSearchClient mock은 기본값(빈 결과)이라 책 정보 자리는 대체 표시, 기록은 그대로 나온다
		mockMvc.perform(get(PATH).with(login(me)))
			.andExpect(status().isOk())
			.andExpect(jsonPath("$.items[0].userBookId").value(id))
			.andExpect(jsonPath("$.items[0].status").value("READING"))
			.andExpect(jsonPath("$.items[0].currentCycle.cycleNo").value(2))
			.andExpect(jsonPath("$.items[0].currentCycle.finishedAt").doesNotExist());
	}

	// --- 거절 ---

	@ParameterizedTest
	@ValueSource(strings = { "WISH", "READING", "PAUSED" })
	void DONE이_아니면_409_INVALID_STATUS_TRANSITION이고_DB_변화가_없다(String from) throws Exception {
		Long me = member("reread-invalid-" + from);
		long id = userBook(me, 921000010L, from);
		if (!from.equals("WISH")) {
			cycle(id, me, 1, LocalDate.of(2026, 11, 3), null, null);
		}
		List<Map<String, Object>> cyclesBefore = cycles(id);

		reread(me, id).andExpect(status().isConflict())
			.andExpect(jsonPath("$.status").value(409))
			.andExpect(jsonPath("$.code").value("INVALID_STATUS_TRANSITION"));

		assertThat(statusOf(id)).isEqualTo(from);
		assertThat(cycles(id)).isEqualTo(cyclesBefore);
	}

	@Test
	void READING_10권이면_재독은_409_READING_LIMIT_EXCEEDED이고_DB_변화가_없다() throws Exception {
		Long me = member("reread-limit");
		readingBooks(me, 921000100L, 10);
		long id = doneBook(me, 921000020L);
		List<Map<String, Object>> cyclesBefore = cycles(id);

		reread(me, id).andExpect(status().isConflict())
			.andExpect(jsonPath("$.status").value(409))
			.andExpect(jsonPath("$.code").value("READING_LIMIT_EXCEEDED"));

		assertThat(statusOf(id)).isEqualTo("DONE");
		assertThat(cycles(id)).isEqualTo(cyclesBefore);
		assertThat(readingCount(me)).isEqualTo(10);
	}

	@Test
	void READING_9권이면_재독할_수_있고_10권이_된다() throws Exception {
		Long me = member("reread-limit-9");
		readingBooks(me, 921000200L, 9);
		long id = doneBook(me, 921000021L);

		reread(me, id).andExpect(status().isOk()).andExpect(jsonPath("$.currentCycle.cycleNo").value(2));

		assertThat(readingCount(me)).isEqualTo(10);
	}

	@Test
	void 남의_id와_없는_id는_같은_404이고_남의_항목은_바뀌지_않는다() throws Exception {
		Long owner = member("reread-owner");
		Long intruder = member("reread-intruder");
		long id = doneBook(owner, 921000030L);
		List<Map<String, Object>> cyclesBefore = cycles(id);

		String forOther = reread(intruder, id).andExpect(status().isNotFound())
			.andExpect(jsonPath("$.code").value("NOT_FOUND"))
			.andReturn()
			.getResponse()
			.getContentAsString(StandardCharsets.UTF_8);

		assertThat(statusOf(id)).isEqualTo("DONE");
		assertThat(cycles(id)).isEqualTo(cyclesBefore);

		long missing = id + 1_000_000;
		String forMissing = reread(intruder, missing).andExpect(status().isNotFound())
			.andReturn()
			.getResponse()
			.getContentAsString(StandardCharsets.UTF_8);
		assertThat(forMissing).isEqualTo(forOther);
	}

	@Test
	void PATCH로_DONE에서_READING은_계속_409다() throws Exception {
		Long me = member("reread-patch");
		long id = doneBook(me, 921000040L);

		changeTo(me, id, "READING").andExpect(status().isConflict())
			.andExpect(jsonPath("$.code").value("INVALID_STATUS_TRANSITION"));

		assertThat(statusOf(id)).isEqualTo("DONE");
		assertThat(cycles(id)).hasSize(1);
	}

	// --- 보안 ---

	@Test
	void 로그인_없이_재독하면_401() throws Exception {
		Long me = member("reread-no-login");
		long id = doneBook(me, 921000050L);
		Cookie xsrf = mockMvc.perform(get("/api/me")).andReturn().getResponse().getCookie(CSRF_COOKIE);
		assertThat(xsrf).isNotNull();

		mockMvc.perform(post(PATH + "/" + id + "/reread").cookie(xsrf).header(CSRF_HEADER, xsrf.getValue()))
			.andExpect(status().isUnauthorized())
			.andExpect(jsonPath("$.code").value("UNAUTHORIZED"));

		assertThat(statusOf(id)).isEqualTo("DONE");
		assertThat(cycles(id)).hasSize(1);
	}

	@Test
	void CSRF_토큰_없이_재독하면_403() throws Exception {
		Long me = member("reread-no-csrf");
		long id = doneBook(me, 921000051L);

		mockMvc.perform(post(PATH + "/" + id + "/reread").with(login(me)))
			.andExpect(status().isForbidden())
			.andExpect(jsonPath("$.code").value("INVALID_CSRF_TOKEN"));

		assertThat(statusOf(id)).isEqualTo("DONE");
		assertThat(cycles(id)).hasSize(1);
	}

	// --- 데이터 불일치 ---

	@Test
	void 회독이_없는_DONE은_500이고_DB_변화가_없다() throws Exception {
		Long me = member("reread-no-cycle");
		long id = userBook(me, 921000060L, "DONE");

		reread(me, id).andExpect(status().isInternalServerError())
			.andExpect(jsonPath("$.code").value("INTERNAL_ERROR"));

		assertThat(statusOf(id)).isEqualTo("DONE");
		assertThat(cycles(id)).isEmpty();
	}

	@Test
	void 최신_회독이_끝나지_않은_DONE은_500이고_DB_변화가_없다() throws Exception {
		Long me = member("reread-unfinished");
		long id = userBook(me, 921000061L, "DONE");
		cycle(id, me, 1, LocalDate.of(2026, 11, 3), null, null);
		List<Map<String, Object>> cyclesBefore = cycles(id);

		reread(me, id).andExpect(status().isInternalServerError())
			.andExpect(jsonPath("$.code").value("INTERNAL_ERROR"));

		assertThat(statusOf(id)).isEqualTo("DONE");
		assertThat(cycles(id)).isEqualTo(cyclesBefore);
	}

}
