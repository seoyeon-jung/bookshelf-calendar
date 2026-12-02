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
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.HashMap;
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

/**
 * READING 10권 제한 (기획서 4.3): 담기(POST status=READING)와 상태 변경(PATCH → READING) 두 경로의 409 응답과 허용 케이스.
 * 동시 요청은 ReadingLimitConcurrencyTest에서 본다.
 * 담는 책은 book 행을 미리 넣어 기존 책 경로를 타게 한다 (YES24를 부르지 않는다).
 * 테스트 구성은 MyBookStatusApiTest와 같게 두어 컨텍스트를 공유한다. CSRF는 GET으로 받은 XSRF-TOKEN 쿠키 값을 헤더로 보낸다.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
class MyBookReadingLimitApiTest {

	private static final String PATH = "/api/me/books";
	private static final String CSRF_COOKIE = "XSRF-TOKEN";
	private static final String CSRF_HEADER = "X-XSRF-TOKEN";
	private static final String LIMIT_MESSAGE = "지금 10권을 읽고 있어요. 한 권을 잠시 멈춤으로 바꿔주세요";

	@Autowired
	MockMvc mockMvc;

	@Autowired
	MemberRepository memberRepository;

	@Autowired
	JdbcTemplate jdbcTemplate;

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

	private long book(long itemId) {
		return insert("book", Map.of("source", "YES24", "isbn13", "978" + String.format("%010d", itemId),
				"yes24_item_id", itemId, "created_at", LocalDateTime.of(2026, 1, 1, 0, 0)));
	}

	/** 서재 항목. READING·PAUSED·DONE이면 회독 1도 만든다 */
	private long userBook(Long memberId, long itemId, String status) {
		long userBookId = insert("user_book", Map.of("user_id", memberId, "book_id", book(itemId), "status", status,
				"created_at", LocalDateTime.of(2026, 11, 1, 0, 0)));
		if (!status.equals("WISH")) {
			Map<String, Object> values = new HashMap<>();
			values.put("user_book_id", userBookId);
			values.put("user_id", memberId);
			values.put("cycle_no", 1);
			values.put("started_at", LocalDate.of(2026, 11, 3));
			insert("reading_cycle", values);
		}
		return userBookId;
	}

	/** READING n권을 채우고 첫 항목의 id를 돌려준다 */
	private long readingBooks(Long memberId, long firstItemId, int n) {
		long first = 0;
		for (int i = 0; i < n; i++) {
			long id = userBook(memberId, firstItemId + i, "READING");
			if (i == 0) {
				first = id;
			}
		}
		return first;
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

	private ResultActions add(Long memberId, long itemId, String status) throws Exception {
		Cookie xsrf = csrfCookie(memberId);
		return mockMvc.perform(post(PATH).with(login(memberId))
			.cookie(xsrf)
			.header(CSRF_HEADER, xsrf.getValue())
			.contentType(MediaType.APPLICATION_JSON)
			.content("{\"itemId\":" + itemId + ",\"status\":\"" + status + "\"}"));
	}

	private ResultActions changeTo(Long memberId, long userBookId, String status) throws Exception {
		Cookie xsrf = csrfCookie(memberId);
		return mockMvc.perform(patch(PATH + "/" + userBookId).with(login(memberId))
			.cookie(xsrf)
			.header(CSRF_HEADER, xsrf.getValue())
			.contentType(MediaType.APPLICATION_JSON)
			.content("{\"status\":\"" + status + "\"}"));
	}

	private static void expectLimitExceeded(ResultActions actions) throws Exception {
		actions.andExpect(status().isConflict())
			.andExpect(jsonPath("$.status").value(409))
			.andExpect(jsonPath("$.code").value("READING_LIMIT_EXCEEDED"))
			.andExpect(jsonPath("$.message").value(LIMIT_MESSAGE));
	}

	private int readingCount(Long memberId) {
		return jdbcTemplate.queryForObject("SELECT COUNT(*) FROM user_book WHERE user_id = ? AND status = 'READING'",
				Integer.class, memberId);
	}

	private int count(String sql, Object... args) {
		return jdbcTemplate.queryForObject(sql, Integer.class, args);
	}

	private String statusOf(long userBookId) {
		return jdbcTemplate.queryForObject("SELECT status FROM user_book WHERE id = ?", String.class, userBookId);
	}

	// --- 담기 (POST) ---

	@Test
	void READING_9권이면_READING으로_담을_수_있고_10권이_된다() throws Exception {
		Long me = member("limit-api-add-9");
		readingBooks(me, 920000001L, 9);
		book(920000100L);

		add(me, 920000100L, "READING").andExpect(status().isCreated()).andExpect(jsonPath("$.status").value("READING"));

		assertThat(readingCount(me)).isEqualTo(10);
	}

	@Test
	void READING_10권이면_READING으로_담기는_409이고_아무것도_저장되지_않는다() throws Exception {
		Long me = member("limit-api-add-10");
		readingBooks(me, 920001001L, 10);
		book(920001100L);

		expectLimitExceeded(add(me, 920001100L, "READING"));

		assertThat(readingCount(me)).isEqualTo(10);
		assertThat(count("SELECT COUNT(*) FROM user_book WHERE user_id = ?", me)).isEqualTo(10);
		assertThat(count("SELECT COUNT(*) FROM reading_cycle WHERE user_id = ?", me)).isEqualTo(10);
	}

	@Test
	void READING_10권이어도_WISH로_담기는_허용된다() throws Exception {
		Long me = member("limit-api-add-wish");
		readingBooks(me, 920002001L, 10);
		book(920002100L);

		add(me, 920002100L, "WISH").andExpect(status().isCreated()).andExpect(jsonPath("$.status").value("WISH"));

		assertThat(readingCount(me)).isEqualTo(10);
	}

	@Test
	void READING_10권에서_이미_담은_책을_READING으로_담으면_ALREADY_IN_SHELF가_우선이다() throws Exception {
		Long me = member("limit-api-add-dup");
		readingBooks(me, 920003001L, 10);
		userBook(me, 920003100L, "WISH");

		add(me, 920003100L, "READING").andExpect(status().isConflict())
			.andExpect(jsonPath("$.code").value("ALREADY_IN_SHELF"));
	}

	@Test
	void 한_권을_PAUSED로_바꾸면_다시_READING으로_담을_수_있다() throws Exception {
		Long me = member("limit-api-add-after-pause");
		long first = readingBooks(me, 920004001L, 10);
		book(920004100L);

		changeTo(me, first, "PAUSED").andExpect(status().isOk());
		add(me, 920004100L, "READING").andExpect(status().isCreated());

		assertThat(readingCount(me)).isEqualTo(10);
	}

	// --- 상태 변경 (PATCH) ---

	@ParameterizedTest
	@ValueSource(strings = { "WISH", "PAUSED" })
	void READING_9권이면_READING으로_바꿀_수_있고_10권이_된다(String from) throws Exception {
		Long me = member("limit-api-patch-9-" + from);
		readingBooks(me, 920005001L, 9);
		long id = userBook(me, 920005100L, from);

		changeTo(me, id, "READING").andExpect(status().isOk()).andExpect(jsonPath("$.status").value("READING"));

		assertThat(readingCount(me)).isEqualTo(10);
	}

	@ParameterizedTest
	@ValueSource(strings = { "WISH", "PAUSED" })
	void READING_10권이면_READING으로_바꾸기는_409이고_상태와_회독이_그대로다(String from) throws Exception {
		Long me = member("limit-api-patch-10-" + from);
		readingBooks(me, 920006001L, 10);
		long id = userBook(me, 920006100L, from);
		int cyclesBefore = count("SELECT COUNT(*) FROM reading_cycle WHERE user_book_id = ?", id);

		expectLimitExceeded(changeTo(me, id, "READING"));

		assertThat(statusOf(id)).isEqualTo(from);
		assertThat(count("SELECT COUNT(*) FROM reading_cycle WHERE user_book_id = ?", id)).isEqualTo(cyclesBefore);
		assertThat(readingCount(me)).isEqualTo(10);
	}

	@ParameterizedTest
	@ValueSource(strings = { "PAUSED", "DONE" })
	void READING_10권이어도_READING에서_빠지는_변경은_허용된다(String target) throws Exception {
		Long me = member("limit-api-patch-out-" + target);
		long first = readingBooks(me, 920007001L, 10);

		changeTo(me, first, target).andExpect(status().isOk()).andExpect(jsonPath("$.status").value(target));

		assertThat(readingCount(me)).isEqualTo(9);
	}

	@Test
	void 한_권을_DONE으로_바꾸면_PAUSED를_다시_READING으로_바꿀_수_있다() throws Exception {
		Long me = member("limit-api-patch-after-done");
		long first = readingBooks(me, 920008001L, 10);
		long paused = userBook(me, 920008100L, "PAUSED");

		changeTo(me, first, "DONE").andExpect(status().isOk());
		changeTo(me, paused, "READING").andExpect(status().isOk());

		assertThat(readingCount(me)).isEqualTo(10);
	}

	@Test
	void READING_10권에서_READING을_READING으로_바꾸면_INVALID_STATUS_TRANSITION이다() throws Exception {
		Long me = member("limit-api-patch-same");
		long first = readingBooks(me, 920009001L, 10);

		changeTo(me, first, "READING").andExpect(status().isConflict())
			.andExpect(jsonPath("$.code").value("INVALID_STATUS_TRANSITION"));
	}

	@Test
	void READING_10권에서_남의_항목을_READING으로_바꾸려_하면_404다() throws Exception {
		Long me = member("limit-api-patch-other-me");
		Long other = member("limit-api-patch-other");
		readingBooks(me, 920010001L, 10);
		long othersWish = userBook(other, 920010100L, "WISH");

		changeTo(me, othersWish, "READING").andExpect(status().isNotFound())
			.andExpect(jsonPath("$.code").value("NOT_FOUND"));

		assertThat(statusOf(othersWish)).isEqualTo("WISH");
	}

}
