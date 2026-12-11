package com.bookshelf.calendar.api.me;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.oauth2Login;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.bookshelf.calendar.TestcontainersConfiguration;
import com.bookshelf.calendar.auth.LoginMember;
import com.bookshelf.calendar.domain.member.Member;
import com.bookshelf.calendar.domain.member.MemberRepository;
import com.bookshelf.calendar.external.booksearch.BookSearchClient;
import jakarta.persistence.EntityManagerFactory;
import jakarta.servlet.http.Cookie;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.hibernate.SessionFactory;
import org.hibernate.stat.Statistics;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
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
 * GET /api/me/books/{id}/delete-preview, DELETE /api/me/books/{id}: 서재에서 하드 삭제 (기획서 4.2, #28).
 * 삭제는 reading_log → reading_cycle → user_book 순서의 벌크 DELETE이고 book 행은 남긴다.
 * CSRF는 GET으로 받은 XSRF-TOKEN 쿠키 값을 헤더로 보낸다 (csrf() 헬퍼 미사용).
 * 테스트 구성(@MockitoBean BookSearchClient 하나)은 다른 API 테스트와 같게 두어 컨텍스트를 공유한다. itemId는 926xxxxxx를 쓴다.
 * 이미 DB에 있는 책을 담는 경로는 YES24를 부르지 않으므로 BookSearchClient 스텁이 필요 없다.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
class MyBookDeleteApiTest {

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

	private long userBook(Long memberId, long bookId, String status) {
		return insert("user_book", Map.of("user_id", memberId, "book_id", bookId, "status", status, "created_at",
				LocalDateTime.of(2026, 11, 1, 0, 0)));
	}

	private long cycle(long userBookId, Long memberId, int cycleNo, LocalDate finishedAt) {
		Map<String, Object> values = new HashMap<>();
		values.put("user_book_id", userBookId);
		values.put("user_id", memberId);
		values.put("cycle_no", cycleNo);
		values.put("started_at", LocalDate.of(2026, 1, 1).plusMonths(cycleNo * 2L));
		values.put("finished_at", finishedAt);
		values.put("finished_precision", (finishedAt == null) ? null : "DAY");
		return insert("reading_cycle", values);
	}

	/** 회독 하나에 기록 n개 (날짜는 시작일부터 하루씩) */
	private void logs(long cycleId, Long memberId, LocalDate from, int n) {
		for (int i = 0; i < n; i++) {
			insert("reading_log", Map.of("cycle_id", cycleId, "user_id", memberId, "read_date", from.plusDays(i),
					"end_page", 10 + i));
		}
	}

	/** 회독 2개(1은 끝남, 2는 진행 중)와 기록(회독 1에 first개, 회독 2에 second개)을 가진 READING 책 */
	private long rereadingBook(Long memberId, long itemId, int first, int second) {
		long id = userBook(memberId, book(itemId), "READING");
		long c1 = cycle(id, memberId, 1, LocalDate.of(2026, 4, 30));
		long c2 = cycle(id, memberId, 2, null);
		logs(c1, memberId, LocalDate.of(2026, 3, 1), first);
		logs(c2, memberId, LocalDate.of(2026, 6, 1), second);
		return id;
	}

	/** 회독 1개(진행 중)와 기록 n개를 가진 READING 책 */
	private long readingBook(Long memberId, long itemId, int n) {
		long id = userBook(memberId, book(itemId), "READING");
		long c1 = cycle(id, memberId, 1, null);
		logs(c1, memberId, LocalDate.of(2026, 3, 1), n);
		return id;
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

	private ResultActions deleteBook(Long memberId, long userBookId) throws Exception {
		Cookie xsrf = csrfCookie(memberId);
		return mockMvc.perform(
				delete(PATH + "/" + userBookId).with(login(memberId)).cookie(xsrf).header(CSRF_HEADER, xsrf.getValue()));
	}

	private ResultActions preview(Long memberId, long userBookId) throws Exception {
		return mockMvc.perform(get(PATH + "/" + userBookId + "/delete-preview").with(login(memberId)));
	}

	private ResultActions add(Long memberId, long itemId, String status) throws Exception {
		Cookie xsrf = csrfCookie(memberId);
		return mockMvc.perform(post(PATH).with(login(memberId))
			.cookie(xsrf)
			.header(CSRF_HEADER, xsrf.getValue())
			.contentType(MediaType.APPLICATION_JSON)
			.content("{\"itemId\":" + itemId + ",\"status\":\"" + status + "\"}"));
	}

	private int count(String sql, Object... args) {
		return jdbcTemplate.queryForObject(sql, Integer.class, args);
	}

	private int logsOf(long userBookId) {
		return count("SELECT COUNT(*) FROM reading_log l JOIN reading_cycle c ON c.id = l.cycle_id WHERE c.user_book_id = ?",
				userBookId);
	}

	private int cyclesOf(long userBookId) {
		return count("SELECT COUNT(*) FROM reading_cycle WHERE user_book_id = ?", userBookId);
	}

	/** 한 사용자의 세 테이블 전체 행 (변화 없음 비교용) */
	private List<List<Map<String, Object>>> rowsOf(Long memberId) {
		return List.of(jdbcTemplate.queryForList("SELECT * FROM user_book WHERE user_id = ? ORDER BY id", memberId),
				jdbcTemplate.queryForList("SELECT * FROM reading_cycle WHERE user_id = ? ORDER BY id", memberId),
				jdbcTemplate.queryForList("SELECT * FROM reading_log WHERE user_id = ? ORDER BY id", memberId));
	}

	private List<Map<String, Object>> books() {
		return jdbcTemplate.queryForList("SELECT * FROM book ORDER BY id");
	}

	// --- 삭제 ---

	@Test
	void 회독_2개와_기록이_있는_책을_지우면_204이고_세_테이블에서_사라지며_다른_데이터는_그대로다() throws Exception {
		Long me = member("del-main");
		Long other = member("del-main-other");
		long target = rereadingBook(me, 926000001L, 4, 3);
		long mine = rereadingBook(me, 926000002L, 2, 1);
		rereadingBook(other, 926000001L + 100, 5, 5);
		assertThat(cyclesOf(target)).isEqualTo(2);
		assertThat(logsOf(target)).isEqualTo(7);
		List<Map<String, Object>> mineUserBook = jdbcTemplate.queryForList("SELECT * FROM user_book WHERE id = ?",
				mine);
		List<Map<String, Object>> mineCycles = jdbcTemplate
			.queryForList("SELECT * FROM reading_cycle WHERE user_book_id = ? ORDER BY id", mine);
		List<Map<String, Object>> mineLogs = jdbcTemplate.queryForList(
				"SELECT l.* FROM reading_log l JOIN reading_cycle c ON c.id = l.cycle_id WHERE c.user_book_id = ? ORDER BY l.id",
				mine);
		List<List<Map<String, Object>>> otherBefore = rowsOf(other);
		List<Map<String, Object>> booksBefore = books();

		deleteBook(me, target).andExpect(status().isNoContent());

		assertThat(count("SELECT COUNT(*) FROM user_book WHERE id = ?", target)).isZero();
		assertThat(cyclesOf(target)).isZero();
		assertThat(count("SELECT COUNT(*) FROM reading_log WHERE user_id = ?", me)).isEqualTo(3);
		assertThat(jdbcTemplate.queryForList("SELECT * FROM user_book WHERE id = ?", mine)).isEqualTo(mineUserBook);
		assertThat(jdbcTemplate.queryForList("SELECT * FROM reading_cycle WHERE user_book_id = ? ORDER BY id", mine))
			.isEqualTo(mineCycles);
		assertThat(jdbcTemplate.queryForList(
				"SELECT l.* FROM reading_log l JOIN reading_cycle c ON c.id = l.cycle_id WHERE c.user_book_id = ? ORDER BY l.id",
				mine))
			.isEqualTo(mineLogs);
		assertThat(rowsOf(other)).isEqualTo(otherBefore);
		// book 행은 공유 식별자라 남는다
		assertThat(books()).isEqualTo(booksBefore);
	}

	@Test
	void 회독이_없는_WISH_책도_지울_수_있다() throws Exception {
		Long me = member("del-wish");
		long id = userBook(me, book(926000011L), "WISH");

		deleteBook(me, id).andExpect(status().isNoContent());

		assertThat(count("SELECT COUNT(*) FROM user_book WHERE id = ?", id)).isZero();
		assertThat(count("SELECT COUNT(*) FROM book WHERE yes24_item_id = ?", 926000011L)).isEqualTo(1);
	}

	@Test
	void 이미_지운_책을_다시_지우면_404다() throws Exception {
		Long me = member("del-twice");
		long id = readingBook(me, 926000021L, 2);

		deleteBook(me, id).andExpect(status().isNoContent());
		deleteBook(me, id).andExpect(status().isNotFound()).andExpect(jsonPath("$.code").value("NOT_FOUND"));
		preview(me, id).andExpect(status().isNotFound()).andExpect(jsonPath("$.code").value("NOT_FOUND"));
	}

	// --- 미리보기 ---

	@Test
	void 미리보기는_실제로_지워질_기록_회독_수와_같다() throws Exception {
		Long me = member("del-preview");
		long id = rereadingBook(me, 926000031L, 6, 3);
		int logsBefore = count("SELECT COUNT(*) FROM reading_log");
		int cyclesBefore = count("SELECT COUNT(*) FROM reading_cycle");

		preview(me, id).andExpect(status().isOk())
			.andExpect(jsonPath("$.logCount").value(9))
			.andExpect(jsonPath("$.cycleCount").value(2));
		// 미리보기는 아무것도 지우지 않는다
		assertThat(count("SELECT COUNT(*) FROM reading_log")).isEqualTo(logsBefore);

		deleteBook(me, id).andExpect(status().isNoContent());

		assertThat(logsBefore - count("SELECT COUNT(*) FROM reading_log")).isEqualTo(9);
		assertThat(cyclesBefore - count("SELECT COUNT(*) FROM reading_cycle")).isEqualTo(2);
	}

	@Test
	void 기록이_없는_책의_미리보기는_기록_0개다() throws Exception {
		Long me = member("del-preview-zero");
		long wish = userBook(me, book(926000041L), "WISH");
		long noLogs = readingBook(me, 926000042L, 0);

		preview(me, wish).andExpect(status().isOk())
			.andExpect(jsonPath("$.logCount").value(0))
			.andExpect(jsonPath("$.cycleCount").value(0));
		preview(me, noLogs).andExpect(status().isOk())
			.andExpect(jsonPath("$.logCount").value(0))
			.andExpect(jsonPath("$.cycleCount").value(1));
	}

	// --- 문장 수 (Hibernate Statistics) ---

	/**
	 * 기록 1개와 30개일 때 삭제의 JDBC 문장 수가 같다 (cascade REMOVE처럼 기록마다 DELETE를 보내지 않는다).
	 * 절대값 7 = users 락 + 소유권 확인(락 없음, #35) + user_book 락 + 회독 id 조회 + DELETE 3 (log, cycle, user_book).
	 * entityDeleteCount 0 = 엔티티 단위 remove가 한 번도 없다 (모두 벌크 DELETE).
	 * CSRF 쿠키를 받는 GET /api/me는 측정 전에 끝낸다.
	 */
	@Test
	void 기록_1개와_30개일_때_삭제_문장_수가_같다() throws Exception {
		Long me = member("del-stat");
		long one = readingBook(me, 926000051L, 1);
		long thirty = readingBook(me, 926000052L, 30);
		Cookie xsrf = csrfCookie(me);

		Statistics statistics = entityManagerFactory.unwrap(SessionFactory.class).getStatistics();
		boolean wasEnabled = statistics.isStatisticsEnabled();
		statistics.setStatisticsEnabled(true);
		try {
			statistics.clear();
			mockMvc.perform(delete(PATH + "/" + one).with(login(me)).cookie(xsrf).header(CSRF_HEADER, xsrf.getValue()))
				.andExpect(status().isNoContent());
			long forOne = statistics.getPrepareStatementCount();
			long deletesForOne = statistics.getEntityDeleteCount();

			statistics.clear();
			mockMvc
				.perform(delete(PATH + "/" + thirty).with(login(me)).cookie(xsrf).header(CSRF_HEADER, xsrf.getValue()))
				.andExpect(status().isNoContent());
			long forThirty = statistics.getPrepareStatementCount();
			long deletesForThirty = statistics.getEntityDeleteCount();

			assertThat(forOne).isEqualTo(7);
			assertThat(forThirty).isEqualTo(forOne);
			assertThat(deletesForOne).isZero();
			assertThat(deletesForThirty).isZero();
		}
		finally {
			statistics.setStatisticsEnabled(wasEnabled);
		}
		assertThat(count("SELECT COUNT(*) FROM reading_log WHERE user_id = ?", me)).isZero();
	}

	// --- 삭제 뒤 다시 담기 ---

	@Test
	void READING_10권_중_1권을_지우면_다른_책을_READING으로_담을_수_있다() throws Exception {
		Long me = member("del-limit");
		long first = 0;
		for (int i = 0; i < 10; i++) {
			long id = readingBook(me, 926000061L + i, 1);
			if (i == 0) {
				first = id;
			}
		}
		long next = 926000071L;
		book(next);
		add(me, next, "READING").andExpect(status().isConflict())
			.andExpect(jsonPath("$.code").value("READING_LIMIT_EXCEEDED"));

		deleteBook(me, first).andExpect(status().isNoContent());

		add(me, next, "READING").andExpect(status().isCreated()).andExpect(jsonPath("$.status").value("READING"));
		assertThat(count("SELECT COUNT(*) FROM user_book WHERE user_id = ? AND status = 'READING'", me))
			.isEqualTo(10);
	}

	@Test
	void 지운_뒤_같은_itemId를_다시_담으면_201이고_회독_1부터_새로_시작한다() throws Exception {
		Long me = member("del-readd");
		long itemId = 926000081L;
		long old = rereadingBook(me, itemId, 2, 2);
		List<Map<String, Object>> booksBefore = books();

		deleteBook(me, old).andExpect(status().isNoContent());
		add(me, itemId, "READING").andExpect(status().isCreated());

		Long newId = jdbcTemplate.queryForObject(
				"SELECT ub.id FROM user_book ub JOIN book b ON b.id = ub.book_id WHERE ub.user_id = ? AND b.yes24_item_id = ?",
				Long.class, me, itemId);
		assertThat(newId).isNotEqualTo(old);
		assertThat(jdbcTemplate.queryForList("SELECT cycle_no FROM reading_cycle WHERE user_book_id = ?", Integer.class,
				newId))
			.containsExactly(1);
		assertThat(logsOf(newId)).isZero();
		assertThat(books()).isEqualTo(booksBefore);
	}

	// --- 소유권 ---

	@Test
	void 남의_id와_없는_id는_같은_404이고_남의_데이터는_그대로다() throws Exception {
		Long me = member("del-idor-me");
		Long other = member("del-idor-other");
		long othersBook = rereadingBook(other, 926000091L, 3, 2);
		long missing = othersBook + 100_000;
		List<List<Map<String, Object>>> before = rowsOf(other);

		String othersBody = deleteBook(me, othersBook).andExpect(status().isNotFound())
			.andReturn()
			.getResponse()
			.getContentAsString();
		String missingBody = deleteBook(me, missing).andExpect(status().isNotFound())
			.andReturn()
			.getResponse()
			.getContentAsString();
		String othersPreview = preview(me, othersBook).andExpect(status().isNotFound())
			.andReturn()
			.getResponse()
			.getContentAsString();
		String missingPreview = preview(me, missing).andExpect(status().isNotFound())
			.andReturn()
			.getResponse()
			.getContentAsString();

		assertThat(othersBody).isEqualTo(missingBody).contains("NOT_FOUND");
		assertThat(othersPreview).isEqualTo(missingPreview).isEqualTo(othersBody);
		assertThat(rowsOf(other)).isEqualTo(before);
	}

	// --- 보안 ---

	@Test
	void 로그인_없이_삭제하거나_미리보면_401() throws Exception {
		Long me = member("del-no-login");
		long id = readingBook(me, 926000101L, 2);
		List<List<Map<String, Object>>> before = rowsOf(me);
		Cookie xsrf = mockMvc.perform(get("/api/me")).andReturn().getResponse().getCookie(CSRF_COOKIE);
		assertThat(xsrf).isNotNull();

		mockMvc.perform(delete(PATH + "/" + id).cookie(xsrf).header(CSRF_HEADER, xsrf.getValue()))
			.andExpect(status().isUnauthorized())
			.andExpect(jsonPath("$.code").value("UNAUTHORIZED"));
		mockMvc.perform(get(PATH + "/" + id + "/delete-preview"))
			.andExpect(status().isUnauthorized())
			.andExpect(jsonPath("$.code").value("UNAUTHORIZED"));

		assertThat(rowsOf(me)).isEqualTo(before);
	}

	@Test
	void CSRF_토큰_없이_삭제하면_403() throws Exception {
		Long me = member("del-no-csrf");
		long id = readingBook(me, 926000111L, 2);
		List<List<Map<String, Object>>> before = rowsOf(me);

		mockMvc.perform(delete(PATH + "/" + id).with(login(me)))
			.andExpect(status().isForbidden())
			.andExpect(jsonPath("$.code").value("INVALID_CSRF_TOKEN"));

		assertThat(rowsOf(me)).isEqualTo(before);
	}

}
