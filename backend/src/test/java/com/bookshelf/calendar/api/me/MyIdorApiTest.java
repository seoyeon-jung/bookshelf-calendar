package com.bookshelf.calendar.api.me;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.oauth2Login;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.request;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.bookshelf.calendar.TestcontainersConfiguration;
import com.bookshelf.calendar.auth.LoginMember;
import com.bookshelf.calendar.common.error.ErrorCode;
import com.bookshelf.calendar.common.error.ErrorResponse;
import com.bookshelf.calendar.domain.member.Member;
import com.bookshelf.calendar.domain.member.MemberRepository;
import com.bookshelf.calendar.external.booksearch.BookSearchClient;
import com.jayway.jsonpath.JsonPath;
import jakarta.servlet.http.Cookie;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.YearMonth;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.Collectors;
import java.util.stream.Stream;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.MethodSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.simple.SimpleJdbcInsert;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.request.RequestPostProcessor;
import org.springframework.web.servlet.mvc.method.annotation.RequestMappingHandlerMapping;
import tools.jackson.databind.json.JsonMapper;

/**
 * IDOR: /api/me/** 의 모든 id 기반 엔드포인트를 한 곳에서 검증한다 (#30).
 * <ul>
 * <li>사용자 B(침입자)가 사용자 A(주인)의 id로 요청하면 없는 id와 같은 404·같은 본문이고, DB 5개 테이블이 그대로다</li>
 * <li>모든 요청에 본문·쿼리의 userId를 주인 id로 위조해 넣는다 (서버는 세션 사용자만 믿는다)</li>
 * <li>주인 대조군: 같은 요청을 주인이 보내면 성공한다. 경로 오타로 난 404(NoResourceFoundException)도 같은 NOT_FOUND 본문이라
 * 대조군이 없으면 테스트가 아무것도 검증하지 않고 통과할 수 있다</li>
 * <li>새 엔드포인트는 {@link #idorEndpoints()}에 한 줄 추가한다. 빠뜨리면 커버리지 가드 테스트가 실패한다</li>
 * </ul>
 * 테스트 구성(@MockitoBean BookSearchClient 하나)은 다른 API 테스트와 같게 두어 컨텍스트를 공유한다. itemId는 940xxxxxx를 쓴다.
 * BookSearchClient는 스텁하지 않는다 (Mockito 기본값 Optional.empty → 책 정보 자리는 대체 표시).
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
class MyIdorApiTest {

	private static final String CSRF_COOKIE = "XSRF-TOKEN";
	private static final String CSRF_HEADER = "X-XSRF-TOKEN";
	private static final long MISSING_OFFSET = 1_000_000;

	/** 경로 변수도 본문 id도 없는 /api/me 엔드포인트 (세션 사용자 기준). 소유권 대상이 아니라 가드에서만 쓴다 */
	private static final Set<String> NO_ID_ENDPOINTS = Set.of("GET /api/me", "PATCH /api/me",
			"PATCH /api/me/shelf-theme", "PATCH /api/me/avatar", "DELETE /api/me", "GET /api/me/books",
			"POST /api/me/books", "POST /api/me/books/quick-done", "GET /api/me/calendar",
			"GET /api/me/year-shelf");

	/**
	 * 여러 id를 한 번에 받아 남의 id·없는 id를 결과에서 조용히 빼는 엔드포인트 (#98 도서 정보 채우기). 404가 아니라 200이므로
	 * idorEndpoints()의 404 검증 대신 {@link #여러_id를_받는_엔드포인트는_남의_id를_없는_id와_같게_빼고_DB가_그대로다()}로 검증한다
	 */
	private static final Set<String> FILTERED_ID_ENDPOINTS = Set.of("GET /api/me/books/info");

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

	@Autowired
	@Qualifier("requestMappingHandlerMapping")
	RequestMappingHandlerMapping handlerMapping;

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

	// --- 엔드포인트 정의 ---

	/** 요청 대상이 되는 주인의 리소스 */
	enum Target {
		READING_BOOK, DONE_BOOK, LOG
	}

	/**
	 * @param path 매핑 패턴 그대로 (경로 변수 {userBookId}·{logId}는 실제 id로 바꾼다). 가드가 이 패턴으로 실제 매핑과 비교한다
	 * @param fields JSON 본문의 필드 부분 (없으면 null). {id}·{yesterday}·{finishedDate}(DONE 책의 완독일)·{loggedDate}를 바꾸고 "userId" 위조 필드를 덧붙인다
	 * @param ownerStatus 주인이 같은 요청을 보냈을 때의 상태 코드 (대조군)
	 * @param note 같은 엔드포인트의 다른 경우를 구분하는 설명 (없으면 null)
	 */
	record Endpoint(HttpMethod method, String path, String fields, Target target, int ownerStatus, String note) {

		String mapping() {
			return method.name() + " " + path;
		}

		@Override
		public String toString() {
			return (note == null) ? mapping() : mapping() + " (" + note + ")";
		}

	}

	/** 새 id 기반 엔드포인트는 여기에 한 줄 추가한다 */
	static Stream<Endpoint> idorEndpoints() {
		return Stream.of(
				new Endpoint(HttpMethod.PATCH, "/api/me/books/{userBookId}", "\"status\":\"PAUSED\"", Target.READING_BOOK, 200, null),
				new Endpoint(HttpMethod.POST, "/api/me/books/{userBookId}/reread", null, Target.DONE_BOOK, 200, null),
				new Endpoint(HttpMethod.PATCH, "/api/me/books/{userBookId}/finished", "\"cycleNo\":1,\"finishedDate\":\"{yesterday}\"", Target.DONE_BOOK, 200, null),
				new Endpoint(HttpMethod.POST, "/api/me/books/{userBookId}/finished-logs", "\"cycleNo\":1,\"readDate\":\"{finishedDate}\"", Target.DONE_BOOK, 201, null),
				new Endpoint(HttpMethod.GET, "/api/me/books/{userBookId}/delete-preview", null, Target.READING_BOOK, 200, null),
				new Endpoint(HttpMethod.DELETE, "/api/me/books/{userBookId}", null, Target.READING_BOOK, 204, null),
				new Endpoint(HttpMethod.POST, "/api/me/logs", "\"userBookId\":{id},\"readDate\":\"{yesterday}\"", Target.READING_BOOK, 201, "본문 userBookId"),
				new Endpoint(HttpMethod.PATCH, "/api/me/logs/{logId}", "\"startPage\":1,\"endPage\":50,\"memo\":\"고침\"", Target.LOG, 200, null),
				new Endpoint(HttpMethod.DELETE, "/api/me/logs/{logId}", null, Target.LOG, 204, null));
	}

	/** 주인이었다면 업무 규칙 위반(409)인 요청. 남의 리소스면 409가 아니라 404여야 존재 여부가 드러나지 않는다 */
	static Stream<Endpoint> businessRuleViolations() {
		return Stream.of(
				new Endpoint(HttpMethod.PATCH, "/api/me/books/{userBookId}", "\"status\":\"READING\"", Target.READING_BOOK, 409, "같은 상태로 전이"),
				new Endpoint(HttpMethod.POST, "/api/me/books/{userBookId}/reread", null, Target.READING_BOOK, 409, "DONE 아닌 책 재독"),
				new Endpoint(HttpMethod.PATCH, "/api/me/books/{userBookId}/finished", "\"cycleNo\":1,\"finishedDate\":\"{yesterday}\"", Target.READING_BOOK, 409, "읽는 중인 책의 완독일"),
				new Endpoint(HttpMethod.POST, "/api/me/books/{userBookId}/finished-logs", "\"cycleNo\":1,\"readDate\":\"{yesterday}\"", Target.DONE_BOOK, 409, "완독 뒤 날짜"),
				new Endpoint(HttpMethod.POST, "/api/me/logs", "\"userBookId\":{id},\"readDate\":\"{yesterday}\"", Target.DONE_BOOK, 409, "DONE 책에 기록"),
				new Endpoint(HttpMethod.POST, "/api/me/logs", "\"userBookId\":{id},\"readDate\":\"{loggedDate}\"", Target.READING_BOOK, 409, "이미 기록한 날짜"));
	}

	// --- 도우미 ---

	/** 주인 A와 침입자 B의 데이터 */
	record Fixture(Long owner, Long intruder, long readingBook, long doneBook, long logId, LocalDate loggedDate,
			long intruderBook, long intruderCycle) {

		long idOf(Target target) {
			return switch (target) {
				case READING_BOOK -> readingBook;
				case DONE_BOOK -> doneBook;
				case LOG -> logId;
			};
		}

	}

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

	private long cycle(long userBookId, Long memberId, LocalDate startedAt, LocalDate finishedAt) {
		Map<String, Object> values = new HashMap<>();
		values.put("user_book_id", userBookId);
		values.put("user_id", memberId);
		values.put("cycle_no", 1);
		values.put("started_at", startedAt);
		values.put("finished_at", finishedAt);
		values.put("finished_precision", (finishedAt == null) ? null : "DAY");
		return insert("reading_cycle", values);
	}

	private long log(long cycleId, Long memberId, LocalDate readDate) {
		return insert("reading_log",
				Map.of("cycle_id", cycleId, "user_id", memberId, "read_date", readDate, "end_page", 20));
	}

	private LocalDate today() {
		return LocalDate.now(clock);
	}

	/**
	 * 주인 A: READING 책(회독 1, 기록 2개), DONE 책(회독 1 완독), WISH 책. 침입자 B: READING 책(회독 1, 기록 1개).
	 * 날짜는 오늘(KST) 기준 과거라 어제 날짜 기록이 가능하다
	 */
	private Fixture fixture(String prefix) {
		Long owner = member(prefix + "-owner");
		Long intruder = member(prefix + "-intruder");
		LocalDate today = today();

		long readingBook = userBook(owner, 940000001L, "READING");
		long readingCycle = cycle(readingBook, owner, today.minusDays(30), null);
		LocalDate loggedDate = today.minusDays(20);
		long logId = log(readingCycle, owner, loggedDate);
		log(readingCycle, owner, today.minusDays(19));

		long doneBook = userBook(owner, 940000002L, "DONE");
		cycle(doneBook, owner, today.minusDays(60), today.minusDays(40));

		userBook(owner, 940000003L, "WISH");

		long intruderBook = userBook(intruder, 940000004L, "READING");
		long intruderCycle = cycle(intruderBook, intruder, today.minusDays(30), null);
		log(intruderCycle, intruder, loggedDate);

		return new Fixture(owner, intruder, readingBook, doneBook, logId, loggedDate, intruderBook, intruderCycle);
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

	/** 엔드포인트를 id로 부른다. 쿼리와 본문에 userId=spoofUserId를 위조해 넣는다 */
	private ResultActions call(Endpoint endpoint, Long memberId, long id, Long spoofUserId, Fixture f)
			throws Exception {
		String uri = endpoint.path().replaceAll("\\{\\w+}", String.valueOf(id)) + "?userId=" + spoofUserId;
		Cookie xsrf = csrfCookie(memberId);
		MockHttpServletRequestBuilder builder = request(endpoint.method(), uri).with(login(memberId))
			.cookie(xsrf)
			.header(CSRF_HEADER, xsrf.getValue());
		if (endpoint.fields() != null) {
			String fields = endpoint.fields()
				.replace("{id}", String.valueOf(id))
				.replace("{yesterday}", today().minusDays(1).toString())
				.replace("{finishedDate}", today().minusDays(40).toString())
				.replace("{loggedDate}", f.loggedDate().toString());
			builder.contentType(MediaType.APPLICATION_JSON).content("{" + fields + ",\"userId\":" + spoofUserId + "}");
		}
		return mockMvc.perform(builder);
	}

	private static String body(ResultActions result) throws Exception {
		return result.andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);
	}

	/** DB 5개 테이블 전체 행 (변화 없음 비교용). 테스트마다 빈 DB에서 시작한다 */
	private Map<String, List<Map<String, Object>>> snapshot() {
		Map<String, List<Map<String, Object>>> rows = new LinkedHashMap<>();
		for (String table : TABLES) {
			rows.put(table, jdbcTemplate.queryForList("SELECT * FROM " + table + " ORDER BY id"));
		}
		return rows;
	}

	/** 한 사용자의 서재·회독·기록 행 */
	private List<List<Map<String, Object>>> rowsOf(Long memberId) {
		return List.of(jdbcTemplate.queryForList("SELECT * FROM user_book WHERE user_id = ? ORDER BY id", memberId),
				jdbcTemplate.queryForList("SELECT * FROM reading_cycle WHERE user_id = ? ORDER BY id", memberId),
				jdbcTemplate.queryForList("SELECT * FROM reading_log WHERE user_id = ? ORDER BY id", memberId));
	}

	private static List<Long> longs(String json, String path) {
		List<Number> values = JsonPath.read(json, path);
		return values.stream().map(Number::longValue).toList();
	}

	/** 남의 id·없는 id 모두 404, 본문이 서로 같고 NOT_FOUND 기준 본문과 같으며, DB가 그대로인지 확인한 뒤 주인 대조군을 부른다 */
	private void assertHiddenThenOwnerGets(Endpoint endpoint, Fixture f) throws Exception {
		long othersId = f.idOf(endpoint.target());
		Map<String, List<Map<String, Object>>> before = snapshot();

		String forOther = body(call(endpoint, f.intruder(), othersId, f.owner(), f).andExpect(status().isNotFound())
			.andExpect(jsonPath("$.code").value("NOT_FOUND")));
		String forMissing = body(call(endpoint, f.intruder(), othersId + MISSING_OFFSET, f.owner(), f)
			.andExpect(status().isNotFound()));

		assertThat(forOther).isEqualTo(forMissing);
		assertThat(jsonMapper.readValue(forOther, ErrorResponse.class))
			.isEqualTo(ErrorResponse.from(ErrorCode.NOT_FOUND));
		assertThat(snapshot()).isEqualTo(before);

		// 대조군: 주인은 같은 요청이 통한다 (경로·본문이 유효함을 증명). 위조 userId는 침입자 id
		call(endpoint, f.owner(), othersId, f.intruder(), f).andExpect(status().is(endpoint.ownerStatus()));
	}

	// --- IDOR ---

	@ParameterizedTest(name = "[{index}] {0}")
	@MethodSource("idorEndpoints")
	void 남의_id와_없는_id는_같은_404_같은_본문이고_DB가_그대로다(Endpoint endpoint) throws Exception {
		assertHiddenThenOwnerGets(endpoint, fixture("idor"));
	}

	@ParameterizedTest(name = "[{index}] {0}")
	@MethodSource("businessRuleViolations")
	void 업무_규칙_위반이_될_요청도_남의_리소스면_409가_아니라_404다(Endpoint endpoint) throws Exception {
		assertHiddenThenOwnerGets(endpoint, fixture("idor-409"));
	}

	// --- 커버리지 가드 ---

	@Test
	void api_me_아래_모든_엔드포인트가_IDOR_표나_id_없는_목록에_있다() {
		Set<String> actual = handlerMapping.getHandlerMethods()
			.keySet()
			.stream()
			.flatMap(info -> info.getPatternValues()
				.stream()
				.filter(pattern -> pattern.equals("/api/me") || pattern.startsWith("/api/me/"))
				.flatMap(pattern -> info.getMethodsCondition()
					.getMethods()
					.stream()
					.map(method -> method.name() + " " + pattern)))
			.collect(Collectors.toSet());
		Set<String> idor = idorEndpoints().map(Endpoint::mapping).collect(Collectors.toSet());

		// 표의 경로가 실제 매핑과 같아야 대조군·가드가 의미가 있다
		assertThat(actual).containsAll(idor).containsAll(NO_ID_ENDPOINTS).containsAll(FILTERED_ID_ENDPOINTS);
		// 새 /api/me 엔드포인트가 생겼는데 표에 없으면 여기서 실패한다 → idorEndpoints(), NO_ID_ENDPOINTS, FILTERED_ID_ENDPOINTS 중 하나에 추가
		assertThat(actual).containsExactlyInAnyOrderElementsOf(
				Stream.of(idor.stream(), NO_ID_ENDPOINTS.stream(), FILTERED_ID_ENDPOINTS.stream())
					.flatMap(Function.identity())
					.collect(Collectors.toSet()));
	}

	// --- 여러 id를 받는 엔드포인트 (#98) ---

	@Test
	void 여러_id를_받는_엔드포인트는_남의_id를_없는_id와_같게_빼고_DB가_그대로다() throws Exception {
		Fixture f = fixture("idor-filtered");
		List<List<Map<String, Object>>> ownerBefore = rowsOf(f.owner());
		String path = "/api/me/books/info";

		// 침입자가 주인의 서재 항목 id로 요청 (쿼리의 userId도 주인으로 위조)
		String others = mockMvc
			.perform(get(path).param("ids", String.valueOf(f.readingBook()))
				.param("userId", String.valueOf(f.owner()))
				.with(login(f.intruder())))
			.andExpect(status().isOk())
			.andExpect(jsonPath("$.items.length()").value(0))
			.andReturn()
			.getResponse()
			.getContentAsString(StandardCharsets.UTF_8);
		String missing = mockMvc
			.perform(get(path).param("ids", String.valueOf(f.readingBook() + MISSING_OFFSET)).with(login(f.intruder())))
			.andExpect(status().isOk())
			.andReturn()
			.getResponse()
			.getContentAsString(StandardCharsets.UTF_8);

		// 남의 id와 없는 id의 응답이 같다 (존재를 드러내지 않음), 남의 책은 YES24도 부르지 않고, DB도 그대로다
		assertThat(others).isEqualTo(missing);
		verify(bookSearchClient, never()).findByItemId(anyLong());
		assertThat(rowsOf(f.owner())).isEqualTo(ownerBefore);

		// 주인 대조군: 같은 id를 주인이 보내면 결과에 들어 있다
		mockMvc.perform(get(path).param("ids", String.valueOf(f.readingBook())).with(login(f.owner())))
			.andExpect(status().isOk())
			.andExpect(jsonPath("$.items.length()").value(1))
			.andExpect(jsonPath("$.items[0].userBookId").value(f.readingBook()));
	}

	// --- 요청의 userId 무시 (양성) ---

	@Test
	void 본문_userId를_남으로_위조해도_기록은_로그인_사용자의_것으로_저장된다() throws Exception {
		Fixture f = fixture("spoof-log");
		List<List<Map<String, Object>>> ownerBefore = rowsOf(f.owner());
		Endpoint postLog = new Endpoint(HttpMethod.POST, "/api/me/logs",
				"\"userBookId\":{id},\"readDate\":\"{yesterday}\"", Target.READING_BOOK, 201, null);

		call(postLog, f.intruder(), f.intruderBook(), f.owner(), f).andExpect(status().isCreated())
			.andExpect(jsonPath("$.userBookId").value(f.intruderBook()));

		Map<String, Object> saved = jdbcTemplate.queryForMap(
				"SELECT * FROM reading_log WHERE cycle_id = ? AND read_date = ?", f.intruderCycle(),
				today().minusDays(1));
		assertThat(((Number) saved.get("user_id")).longValue()).isEqualTo(f.intruder());
		assertThat(rowsOf(f.owner())).isEqualTo(ownerBefore);
	}

	@Test
	void 본문_userId를_남으로_위조해도_상태_변경은_로그인_사용자의_책에만_적용된다() throws Exception {
		Fixture f = fixture("spoof-status");
		List<List<Map<String, Object>>> ownerBefore = rowsOf(f.owner());
		Endpoint patchStatus = new Endpoint(HttpMethod.PATCH, "/api/me/books/{userBookId}", "\"status\":\"PAUSED\"",
				Target.READING_BOOK, 200, null);

		call(patchStatus, f.intruder(), f.intruderBook(), f.owner(), f).andExpect(status().isOk());

		assertThat(jdbcTemplate.queryForObject("SELECT status FROM user_book WHERE id = ?", String.class,
				f.intruderBook()))
			.isEqualTo("PAUSED");
		assertThat(rowsOf(f.owner())).isEqualTo(ownerBefore);
	}

	// --- 목록 격리 ---

	@ParameterizedTest(name = "[{index}] status={0}")
	@ValueSource(strings = { "", "READING", "PAUSED", "DONE", "WISH" })
	void 서재_목록에는_userId를_위조해도_내_책만_나온다(String status) throws Exception {
		Long owner = member("list-idor-owner-" + status);
		Long me = member("list-idor-me-" + status);
		long n = 940000100L;
		for (String s : List.of("READING", "PAUSED", "DONE", "WISH")) {
			userBook(owner, n++, s);
		}
		List<Long> ownerIds = jdbcTemplate.queryForList("SELECT id FROM user_book WHERE user_id = ?", Long.class,
				owner);
		long myReading = userBook(me, n++, "READING");
		long myWish = userBook(me, n, "WISH");
		List<Long> expected = switch (status) {
			case "" -> List.of(myReading, myWish);
			case "READING" -> List.of(myReading);
			case "WISH" -> List.of(myWish);
			default -> List.of();
		};

		MockHttpServletRequestBuilder request = get("/api/me/books").param("userId", String.valueOf(owner))
			.with(login(me));
		if (!status.isEmpty()) {
			request.param("status", status);
		}
		String json = body(mockMvc.perform(request).andExpect(status().isOk()));

		List<Long> ids = longs(json, "$.items[*].userBookId");
		assertThat(ids).containsExactlyInAnyOrderElementsOf(expected).doesNotContainAnyElementsOf(ownerIds);
	}

	@Test
	void 캘린더에는_userId를_위조해도_내_기록만_나온다() throws Exception {
		Fixture f = fixture("cal-idor");
		YearMonth month = YearMonth.from(f.loggedDate());

		String json = body(mockMvc
			.perform(get("/api/me/calendar").param("month", month.toString())
				.param("userId", String.valueOf(f.owner()))
				.with(login(f.intruder())))
			.andExpect(status().isOk()));

		List<Long> spineBooks = longs(json, "$.days[*].spines[*].userBookId");
		assertThat(spineBooks).isNotEmpty().containsOnly(f.intruderBook());
	}

	@Test
	void 연간_책장에는_userId를_위조해도_내_책만_나온다() throws Exception {
		Fixture f = fixture("year-shelf-idor");
		// 주인의 DONE 책은 fixture에서 오늘 - 40일에 완독
		String year = String.valueOf(today().minusDays(40).getYear());

		String forIntruder = body(mockMvc
			.perform(get("/api/me/year-shelf").param("year", year)
				.param("userId", String.valueOf(f.owner()))
				.with(login(f.intruder())))
			.andExpect(status().isOk()));
		assertThat(longs(forIntruder, "$.months[*].books[*].userBookId")).isEmpty();
		assertThat(longs(forIntruder, "$.reading[*].userBookId")).containsExactly(f.intruderBook());

		// 같은 요청을 주인이 하면 주인의 책이 보인다 (위 검증이 빈 데이터로 통과한 것이 아님)
		String forOwner = body(mockMvc
			.perform(get("/api/me/year-shelf").param("year", year)
				.param("userId", String.valueOf(f.intruder()))
				.with(login(f.owner())))
			.andExpect(status().isOk()));
		assertThat(longs(forOwner, "$.months[*].books[*].userBookId")).containsExactly(f.doneBook());
		assertThat(longs(forOwner, "$.reading[*].userBookId")).containsExactly(f.readingBook());
	}

}
