package com.bookshelf.calendar.api.me;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.BDDMockito.given;
import static org.mockito.Mockito.clearInvocations;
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
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import org.hibernate.SessionFactory;
import org.hibernate.stat.Statistics;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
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
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.json.JsonMapper;

/**
 * GET /api/me/books: 내 서재 목록.
 * 데이터는 JDBC로 직접 넣는다 (담기 흐름의 YES24 확인이 캐시를 채우지 않게, created_at을 정해 순서를 결정적으로).
 * BookInfoService 캐시는 컨텍스트에서 공유되므로 테스트마다 서로 다른 itemId(916xxxxxx)를 쓴다.
 * 테스트 구성(@MockitoBean BookSearchClient 하나)은 MyBookApiTest와 같게 두어 컨텍스트를 공유한다.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
class MyBookListApiTest {

	private static final String PATH = "/api/me/books";

	@Autowired
	MockMvc mockMvc;

	@Autowired
	MemberRepository memberRepository;

	@Autowired
	JdbcTemplate jdbcTemplate;

	@Autowired
	JsonMapper jsonMapper;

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

	private static BookSummary book(long itemId) {
		return new BookSummary(itemId, "978" + String.format("%010d", itemId), "샘플 도서 " + itemId, "샘플 부제",
				"테스트 저자", "테스트출판사", LocalDate.of(2026, 1, 1), 150, 130, 200, 15, "국내도서-소설",
				"https://image.yes24.com/goods/" + itemId + "/L", "https://image.yes24.com/goods/" + itemId + "/SIDE/L",
				"https://www.yes24.com/product/goods/" + itemId);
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

	private long customBook(Long ownerId) {
		Map<String, Object> values = new HashMap<>();
		values.put("source", "CUSTOM");
		values.put("owner_user_id", ownerId);
		values.put("custom_title", "직접 입력한 책");
		values.put("created_at", LocalDateTime.of(2026, 1, 1, 0, 0));
		return insert("book", values);
	}

	private long userBook(Long memberId, long bookId, String status, LocalDateTime createdAt) {
		return insert("user_book",
				Map.of("user_id", memberId, "book_id", bookId, "status", status, "created_at", createdAt));
	}

	private long cycle(long userBookId, Long memberId, int cycleNo, LocalDate startedAt, LocalDate finishedAt) {
		Map<String, Object> values = new HashMap<>();
		values.put("user_book_id", userBookId);
		values.put("user_id", memberId);
		values.put("cycle_no", cycleNo);
		values.put("started_at", startedAt);
		values.put("finished_at", finishedAt);
		values.put("finished_precision", (finishedAt == null) ? null : "DAY");
		return insert("reading_cycle", values);
	}

	private void readingLog(Long memberId, long cycleId, LocalDate readDate) {
		insert("reading_log", Map.of("user_id", memberId, "cycle_id", cycleId, "read_date", readDate));
	}

	private static LocalDateTime at(int minute) {
		return LocalDateTime.of(2026, 11, 1, 10, minute);
	}

	private ResultActions list(Long memberId, String query) throws Exception {
		return mockMvc.perform(get(PATH + query).with(login(memberId)));
	}

	private List<Map<String, Object>> items(ResultActions result) throws Exception {
		String body = result.andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);
		Map<String, Object> json = jsonMapper.readValue(body, new TypeReference<>() {
		});
		@SuppressWarnings("unchecked")
		List<Map<String, Object>> items = (List<Map<String, Object>>) json.get("items");
		return items;
	}

	private static List<Long> userBookIds(List<Map<String, Object>> items) {
		return items.stream().map(item -> ((Number) item.get("userBookId")).longValue()).toList();
	}

	// --- 기본 ---

	@Test
	void 내_책만_최근_담은_순으로_나오고_회독과_책_정보와_출처가_있다() throws Exception {
		Long me = member("list-me");
		Long other = member("list-other");
		long older = userBook(me, yes24Book(916000001L), "DONE", at(1));
		long newer = userBook(me, yes24Book(916000002L), "READING", at(2));
		userBook(other, yes24Book(916000003L), "READING", at(3));
		cycle(older, me, 1, LocalDate.of(2026, 10, 1), LocalDate.of(2026, 10, 20));
		cycle(older, me, 2, LocalDate.of(2026, 11, 1), LocalDate.of(2026, 11, 15));
		cycle(newer, me, 1, LocalDate.of(2026, 11, 20), null);
		given(bookSearchClient.findByItemId(916000001L)).willReturn(Optional.of(book(916000001L)));
		given(bookSearchClient.findByItemId(916000002L)).willReturn(Optional.of(book(916000002L)));

		ResultActions result = list(me, "")
			.andExpect(status().isOk())
			.andExpect(jsonPath("$.items.length()").value(2))
			.andExpect(jsonPath("$.items[0].userBookId").value(newer))
			.andExpect(jsonPath("$.items[0].status").value("READING"))
			.andExpect(jsonPath("$.items[0].source").value("YES24"))
			.andExpect(jsonPath("$.items[0].itemId").value(916000002L))
			.andExpect(jsonPath("$.items[0].detailUrl").value("https://www.yes24.com/product/goods/916000002"))
			.andExpect(jsonPath("$.items[0].currentCycle.cycleNo").value(1))
			// Jackson 3 기본: LocalDate는 "yyyy-MM-dd" 문자열
			.andExpect(jsonPath("$.items[0].currentCycle.startedAt").value("2026-11-20"))
			.andExpect(jsonPath("$.items[0].currentCycle.finishedAt").doesNotExist())
			.andExpect(jsonPath("$.items[0].bookInfo.title").value("샘플 도서 916000002"))
			.andExpect(jsonPath("$.items[0].bookInfoUnavailableReason").doesNotExist())
			// DONE 책의 현재 회독은 cycle_no가 가장 큰 회독
			.andExpect(jsonPath("$.items[1].userBookId").value(older))
			.andExpect(jsonPath("$.items[1].currentCycle.cycleNo").value(2))
			.andExpect(jsonPath("$.items[1].currentCycle.finishedAt").value("2026-11-15"))
			.andExpect(jsonPath("$.items[1].currentCycle.finishedPrecision").value("DAY"))
			.andExpect(jsonPath("$.attribution.text").value("도서 정보 제공: 예스24"))
			.andExpect(jsonPath("$.attribution.url").value("https://www.yes24.com"));

		// 엔티티를 그대로 내보내지 않는다 (user, book 객체 없음)
		Map<String, Object> first = items(result).get(0);
		assertThat(first).containsOnlyKeys("userBookId", "status", "addedAt", "source", "itemId", "detailUrl",
				"currentCycle", "bookInfo", "bookInfoUnavailableReason", "color");
		verify(bookSearchClient, never()).findByItemId(916000003L);
	}

	@Test
	void 같은_초에_담은_책은_id가_큰_것이_먼저다() throws Exception {
		Long me = member("list-tie");
		long first = userBook(me, yes24Book(916000011L), "WISH", at(5));
		long second = userBook(me, yes24Book(916000012L), "WISH", at(5));
		given(bookSearchClient.findByItemId(anyLong())).willReturn(Optional.empty());

		assertThat(userBookIds(items(list(me, "").andExpect(status().isOk())))).containsExactly(second, first);
	}

	@Test
	void status로_거르고_생략하면_전체다() throws Exception {
		Long me = member("list-filter");
		long wish = userBook(me, yes24Book(916000021L), "WISH", at(1));
		long reading = userBook(me, yes24Book(916000022L), "READING", at(2));
		long paused = userBook(me, yes24Book(916000023L), "PAUSED", at(3));
		cycle(reading, me, 1, LocalDate.of(2026, 11, 1), null);
		cycle(paused, me, 1, LocalDate.of(2026, 11, 1), null);
		given(bookSearchClient.findByItemId(anyLong())).willReturn(Optional.empty());

		assertThat(userBookIds(items(list(me, "?status=READING").andExpect(status().isOk())))).containsExactly(reading);
		assertThat(userBookIds(items(list(me, "?status=WISH").andExpect(status().isOk())))).containsExactly(wish);
		assertThat(items(list(me, "?status=DONE").andExpect(status().isOk()))).isEmpty();
		assertThat(userBookIds(items(list(me, "").andExpect(status().isOk())))).containsExactly(paused, reading,
				wish);
		// WISH는 회독이 없다
		list(me, "?status=WISH").andExpect(jsonPath("$.items[0].currentCycle").doesNotExist());
	}

	@Test
	void 잘못된_status는_400() throws Exception {
		Long me = member("list-bad-status");

		list(me, "?status=FOO").andExpect(status().isBadRequest())
			.andExpect(jsonPath("$.code").value("INVALID_REQUEST"));
	}

	@Test
	void 달_모름_YEAR_완독_책도_200이고_currentCycle은_1월1일과_YEAR다() throws Exception {
		Long me = member("list-year");
		long id = userBook(me, yes24Book(916000061L), "DONE", at(1));
		Map<String, Object> values = new HashMap<>();
		values.put("user_book_id", id);
		values.put("user_id", me);
		values.put("cycle_no", 1);
		values.put("started_at", null);
		values.put("finished_at", LocalDate.of(2026, 1, 1));
		values.put("finished_precision", "YEAR");
		insert("reading_cycle", values);
		given(bookSearchClient.findByItemId(916000061L)).willReturn(Optional.of(book(916000061L)));

		list(me, "?status=DONE").andExpect(status().isOk())
			.andExpect(jsonPath("$.items.length()").value(1))
			.andExpect(jsonPath("$.items[0].userBookId").value(id))
			.andExpect(jsonPath("$.items[0].currentCycle.cycleNo").value(1))
			.andExpect(jsonPath("$.items[0].currentCycle.startedAt").doesNotExist())
			.andExpect(jsonPath("$.items[0].currentCycle.finishedAt").value("2026-01-01"))
			.andExpect(jsonPath("$.items[0].currentCycle.finishedPrecision").value("YEAR"));
	}

	@Test
	void 빈_서재는_빈_목록이고_YES24를_부르지_않는다() throws Exception {
		Long me = member("list-empty");

		list(me, "").andExpect(status().isOk())
			.andExpect(jsonPath("$.items.length()").value(0))
			.andExpect(jsonPath("$.attribution.text").value("도서 정보 제공: 예스24"));

		verify(bookSearchClient, never()).findByItemId(anyLong());
	}

	@Test
	void 최대_100권까지만_최근_순으로_나온다() throws Exception {
		Long me = member("list-limit");
		long oldest = 0;
		for (int i = 0; i < 101; i++) {
			long id = userBook(me, yes24Book(916100000L + i), "WISH", LocalDateTime.of(2026, 1, 1, 0, 0).plusMinutes(i));
			if (i == 0) {
				oldest = id;
			}
		}
		given(bookSearchClient.findByItemId(anyLong())).willReturn(Optional.empty());

		List<Long> ids = userBookIds(items(list(me, "").andExpect(status().isOk())));

		assertThat(ids).hasSize(100).doesNotContain(oldest);
	}

	// --- 책 정보 조회 실패 ---

	@Test
	void 일부_책의_조회가_실패하면_그_책만_bookInfo가_없고_이유가_있으며_200이다() throws Exception {
		Long me = member("list-partial");
		long ok = userBook(me, yes24Book(916000031L), "READING", at(4));
		long unavailable = userBook(me, yes24Book(916000032L), "READING", at(3));
		long rateLimited = userBook(me, yes24Book(916000033L), "WISH", at(2));
		long notFound = userBook(me, yes24Book(916000034L), "WISH", at(1));
		cycle(ok, me, 1, LocalDate.of(2026, 11, 1), null);
		cycle(unavailable, me, 1, LocalDate.of(2026, 11, 2), null);
		given(bookSearchClient.findByItemId(916000031L)).willReturn(Optional.of(book(916000031L)));
		given(bookSearchClient.findByItemId(916000032L)).willThrow(new BookSearchUnavailableException());
		given(bookSearchClient.findByItemId(916000033L))
			.willThrow(new BookSearchRateLimitException(RateLimitScope.PER_SECOND));
		given(bookSearchClient.findByItemId(916000034L)).willReturn(Optional.empty());

		list(me, "").andExpect(status().isOk())
			.andExpect(jsonPath("$.items[0].userBookId").value(ok))
			.andExpect(jsonPath("$.items[0].bookInfo.title").value("샘플 도서 916000031"))
			.andExpect(jsonPath("$.items[0].bookInfoUnavailableReason").doesNotExist())
			// 실패해도 기록(상태·회독)과 출처 링크는 그대로
			.andExpect(jsonPath("$.items[1].userBookId").value(unavailable))
			.andExpect(jsonPath("$.items[1].status").value("READING"))
			.andExpect(jsonPath("$.items[1].currentCycle.startedAt").value("2026-11-02"))
			.andExpect(jsonPath("$.items[1].detailUrl").value("https://www.yes24.com/product/goods/916000032"))
			.andExpect(jsonPath("$.items[1].bookInfo").doesNotExist())
			.andExpect(jsonPath("$.items[1].bookInfoUnavailableReason").value("TEMPORARY"))
			.andExpect(jsonPath("$.items[2].bookInfo").doesNotExist())
			.andExpect(jsonPath("$.items[2].bookInfoUnavailableReason").value("TEMPORARY"))
			.andExpect(jsonPath("$.items[3].bookInfo").doesNotExist())
			.andExpect(jsonPath("$.items[3].bookInfoUnavailableReason").value("NOT_FOUND"));
	}

	@Test
	void CUSTOM_책은_YES24를_부르지_않고_bookInfo가_없다() throws Exception {
		Long me = member("list-custom");
		long custom = userBook(me, customBook(me), "WISH", at(1));

		list(me, "").andExpect(status().isOk())
			.andExpect(jsonPath("$.items[0].userBookId").value(custom))
			.andExpect(jsonPath("$.items[0].source").value("CUSTOM"))
			.andExpect(jsonPath("$.items[0].itemId").doesNotExist())
			.andExpect(jsonPath("$.items[0].detailUrl").doesNotExist())
			.andExpect(jsonPath("$.items[0].bookInfo").doesNotExist())
			.andExpect(jsonPath("$.items[0].bookInfoUnavailableReason").doesNotExist());

		verify(bookSearchClient, never()).findByItemId(anyLong());
	}

	// --- 캐시·쿼리 수 ---

	@Test
	void YES24는_캐시_미스인_책만_부른다() throws Exception {
		Long me = member("list-cache");
		userBook(me, yes24Book(916000041L), "WISH", at(1));
		given(bookSearchClient.findByItemId(916000041L)).willReturn(Optional.of(book(916000041L)));
		given(bookSearchClient.findByItemId(916000042L)).willReturn(Optional.of(book(916000042L)));
		list(me, "").andExpect(status().isOk());
		verify(bookSearchClient, times(1)).findByItemId(916000041L);
		clearInvocations(bookSearchClient);

		userBook(me, yes24Book(916000042L), "WISH", at(2));
		list(me, "").andExpect(status().isOk())
			.andExpect(jsonPath("$.items[0].bookInfo.title").value("샘플 도서 916000042"))
			.andExpect(jsonPath("$.items[1].bookInfo.title").value("샘플 도서 916000041"));

		verify(bookSearchClient, never()).findByItemId(916000041L);
		verify(bookSearchClient, times(1)).findByItemId(916000042L);
	}

	@Test
	void 책_수와_관계없이_SQL은_2번이다_N_플러스_1_없음() throws Exception {
		Long one = member("list-n1-one");
		Long five = member("list-n1-five");
		long single = userBook(one, yes24Book(916000051L), "READING", at(1));
		cycle(single, one, 1, LocalDate.of(2026, 11, 1), null);
		for (int i = 0; i < 5; i++) {
			long id = userBook(five, yes24Book(916000052L + i), "DONE", at(i));
			cycle(id, five, 1, LocalDate.of(2026, 10, 1), LocalDate.of(2026, 10, 10));
			cycle(id, five, 2, LocalDate.of(2026, 11, 1), LocalDate.of(2026, 11, 10));
		}
		given(bookSearchClient.findByItemId(anyLong())).willReturn(Optional.empty());

		Statistics statistics = entityManagerFactory.unwrap(SessionFactory.class).getStatistics();
		boolean wasEnabled = statistics.isStatisticsEnabled();
		statistics.setStatisticsEnabled(true);
		try {
			statistics.clear();
			list(one, "").andExpect(status().isOk()).andExpect(jsonPath("$.items.length()").value(1));
			long forOne = statistics.getPrepareStatementCount();

			statistics.clear();
			list(five, "").andExpect(status().isOk())
				.andExpect(jsonPath("$.items.length()").value(5))
				.andExpect(jsonPath("$.items[0].currentCycle.cycleNo").value(2));
			long forFive = statistics.getPrepareStatementCount();

			assertThat(forOne).isEqualTo(2);
			assertThat(forFive).isEqualTo(forOne);
		}
		finally {
			statistics.setStatisticsEnabled(wasEnabled);
		}
	}

	// --- 책등 색 (#77) ---

	@Test
	void 서재_color는_같은_책의_달력_color와_같고_다른_사용자_책은_섞이지_않는다() throws Exception {
		Long me = member("list-color-me");
		Long other = member("list-color-other");
		// 연속한 book id 4개(YES24 3권 + CUSTOM 1권)라 색이 서로 다르다
		List<Long> bookIds = List.of(yes24Book(916000101L), yes24Book(916000102L), yes24Book(916000103L),
				customBook(me));
		Map<Long, Long> bookIdByUserBook = new HashMap<>();
		for (int i = 0; i < bookIds.size(); i++) {
			long userBookId = userBook(me, bookIds.get(i), "READING", at(i));
			long cycleId = cycle(userBookId, me, 1, LocalDate.of(2026, 11, 1), null);
			readingLog(me, cycleId, LocalDate.of(2026, 11, i + 1));
			bookIdByUserBook.put(userBookId, bookIds.get(i));
		}
		long otherBookId = yes24Book(916000104L);
		long otherUserBook = userBook(other, otherBookId, "READING", at(9));
		readingLog(other, cycle(otherUserBook, other, 1, LocalDate.of(2026, 11, 1), null), LocalDate.of(2026, 11, 1));
		// 색은 도서 정보 조회 결과와 관계없다
		given(bookSearchClient.findByItemId(anyLong())).willReturn(Optional.empty());

		Map<Long, String> libraryColors = colorsByUserBook(items(list(me, "").andExpect(status().isOk())));
		Map<Long, String> calendarColors = calendarColors(me, "2026-11");

		assertThat(libraryColors).hasSize(4).isEqualTo(calendarColors);
		bookIdByUserBook.forEach((userBookId, bookId) -> assertThat(libraryColors.get(userBookId))
			.isEqualTo("spine-" + (bookId % 6 + 1)));
		assertThat(Set.copyOf(libraryColors.values())).hasSize(4);
		// 다른 사용자 목록에는 그 사용자의 책만, 같은 규칙의 색으로
		assertThat(colorsByUserBook(items(list(other, "").andExpect(status().isOk()))))
			.containsExactly(Map.entry(otherUserBook, "spine-" + (otherBookId % 6 + 1)));
	}

	private static Map<Long, String> colorsByUserBook(List<Map<String, Object>> items) {
		Map<Long, String> colors = new HashMap<>();
		items.forEach(item -> colors.put(((Number) item.get("userBookId")).longValue(), (String) item.get("color")));
		return colors;
	}

	/** 달력 응답의 서재 항목별 책등 색 */
	private Map<Long, String> calendarColors(Long memberId, String month) throws Exception {
		String body = mockMvc.perform(get("/api/me/calendar").param("month", month).with(login(memberId)))
			.andExpect(status().isOk())
			.andReturn()
			.getResponse()
			.getContentAsString(StandardCharsets.UTF_8);
		Map<String, Object> json = jsonMapper.readValue(body, new TypeReference<>() {
		});
		@SuppressWarnings("unchecked")
		List<Map<String, Object>> days = (List<Map<String, Object>>) json.get("days");
		Map<Long, String> colors = new HashMap<>();
		for (Map<String, Object> day : days) {
			@SuppressWarnings("unchecked")
			List<Map<String, Object>> spines = (List<Map<String, Object>>) day.get("spines");
			colors.putAll(colorsByUserBook(spines));
		}
		return colors;
	}

	// --- 보안 ---

	@Test
	void 로그인_없이_조회하면_401() throws Exception {
		mockMvc.perform(get(PATH)).andExpect(status().isUnauthorized())
			.andExpect(jsonPath("$.code").value("UNAUTHORIZED"));

		verify(bookSearchClient, never()).findByItemId(anyLong());
	}


	// --- 점진 로딩 (#98) ---

	private ResultActions info(Long memberId, String ids) throws Exception {
		return mockMvc.perform(get(PATH + "/info").param("ids", ids).with(login(memberId)));
	}

	@Test
	void deferInfo면_캐시에_없는_책은_YES24를_부르지_않고_PENDING으로_바로_응답한다() throws Exception {
		Long me = member("defer-pending");
		long ub1 = userBook(me, yes24Book(916900001L), "READING", at(1));
		long ub2 = userBook(me, yes24Book(916900002L), "WISH", at(2));
		long custom = userBook(me, customBook(me), "WISH", at(3));

		List<Map<String, Object>> items = items(list(me, "?deferInfo=true").andExpect(status().isOk()));

		verify(bookSearchClient, never()).findByItemId(anyLong());
		Map<Long, Map<String, Object>> byId = new HashMap<>();
		items.forEach(item -> byId.put(((Number) item.get("userBookId")).longValue(), item));
		for (long id : List.of(ub1, ub2)) {
			assertThat(byId.get(id).get("bookInfo")).isNull();
			assertThat(byId.get(id).get("bookInfoUnavailableReason")).isEqualTo("PENDING");
			// 링크는 DB의 itemId로 만들어 도서 정보 없이도 있다 (출처 표기·상세 링크 규칙)
			assertThat(byId.get(id).get("detailUrl")).isNotNull();
		}
		// CUSTOM 책은 YES24와 관계없으므로 PENDING이 아니다
		assertThat(byId.get(custom).get("bookInfoUnavailableReason")).isNull();
	}

	@Test
	void 도서_정보_API로_채우면_캐시에_들어가_다음_deferInfo_목록에는_정보가_있다() throws Exception {
		Long me = member("defer-fill");
		long ub1 = userBook(me, yes24Book(916900011L), "READING", at(1));
		long ub2 = userBook(me, yes24Book(916900012L), "DONE", at(2));
		given(bookSearchClient.findByItemId(916900011L)).willReturn(Optional.of(book(916900011L)));
		given(bookSearchClient.findByItemId(916900012L)).willReturn(Optional.empty());

		info(me, ub1 + "," + ub2).andExpect(status().isOk())
			.andExpect(jsonPath("$.items.length()").value(2))
			.andExpect(jsonPath("$.items[0].userBookId").value(ub1))
			.andExpect(jsonPath("$.items[0].bookInfo.title").value("샘플 도서 916900011"))
			.andExpect(jsonPath("$.items[0].bookInfo.spineUrl").isNotEmpty())
			.andExpect(jsonPath("$.items[0].bookInfoUnavailableReason").isEmpty())
			// 150쪽 → 분량 단계 1 (~200쪽)
			.andExpect(jsonPath("$.items[0].heightLevel").value(1))
			.andExpect(jsonPath("$.items[1].userBookId").value(ub2))
			.andExpect(jsonPath("$.items[1].bookInfo").isEmpty())
			.andExpect(jsonPath("$.items[1].bookInfoUnavailableReason").value("NOT_FOUND"))
			// 쪽수를 모르면 2
			.andExpect(jsonPath("$.items[1].heightLevel").value(2));

		List<Map<String, Object>> items = items(list(me, "?deferInfo=true").andExpect(status().isOk()));
		Map<Long, Map<String, Object>> byId = new HashMap<>();
		items.forEach(item -> byId.put(((Number) item.get("userBookId")).longValue(), item));
		assertThat(byId.get(ub1).get("bookInfo")).isNotNull();
		assertThat(byId.get(ub1).get("bookInfoUnavailableReason")).isNull();
		// 상품 없음도 캐시되므로 PENDING이 아니라 NOT_FOUND
		assertThat(byId.get(ub2).get("bookInfoUnavailableReason")).isEqualTo("NOT_FOUND");
		// 채울 때 1번씩만 불렀다 (목록은 캐시만 읽음)
		verify(bookSearchClient, times(1)).findByItemId(916900011L);
		verify(bookSearchClient, times(1)).findByItemId(916900012L);
	}

	@Test
	void 도서_정보_API는_남의_책_없는_id_CUSTOM_책을_결과에서_빼고_200이다() throws Exception {
		Long me = member("info-owner");
		Long other = member("info-other");
		long mine = userBook(me, yes24Book(916900021L), "READING", at(1));
		long others = userBook(other, yes24Book(916900022L), "READING", at(2));
		long custom = userBook(me, customBook(me), "WISH", at(3));
		given(bookSearchClient.findByItemId(916900021L)).willReturn(Optional.of(book(916900021L)));

		info(me, mine + "," + others + "," + custom + ",999999999").andExpect(status().isOk())
			.andExpect(jsonPath("$.items.length()").value(1))
			.andExpect(jsonPath("$.items[0].userBookId").value(mine));

		// 남의 책은 YES24도 부르지 않는다 (존재를 드러내지 않음)
		verify(bookSearchClient, never()).findByItemId(916900022L);
	}

	@ParameterizedTest
	@ValueSource(strings = { "", "0", "-1", "abc", "1,,2", "1,2,3,4,5,6,7,8,9,10,11" })
	void 도서_정보_API는_ids가_비었거나_양수가_아니거나_10개를_넘으면_400(String ids) throws Exception {
		Long me = member("info-invalid-" + ids.length());

		info(me, ids).andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("INVALID_REQUEST"));

		verify(bookSearchClient, never()).findByItemId(anyLong());
	}

	@Test
	void 도서_정보_API는_같은_id를_여러_번_보내도_한_번만_돌려준다() throws Exception {
		Long me = member("info-dup");
		long mine = userBook(me, yes24Book(916900031L), "READING", at(1));
		given(bookSearchClient.findByItemId(916900031L)).willReturn(Optional.of(book(916900031L)));

		info(me, mine + "," + mine).andExpect(status().isOk()).andExpect(jsonPath("$.items.length()").value(1));
	}

	@Test
	void 도서_정보_API도_로그인_없이는_401() throws Exception {
		mockMvc.perform(get(PATH + "/info").param("ids", "1")).andExpect(status().isUnauthorized());

		verify(bookSearchClient, never()).findByItemId(anyLong());
	}

}
