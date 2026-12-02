package com.bookshelf.calendar.api.me;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.BDDMockito.given;
import static org.mockito.Mockito.clearInvocations;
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
import java.time.LocalDate;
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
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.RequestPostProcessor;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.json.JsonMapper;

/**
 * POST /api/me/books: 서재에 YES24 책 담기 (도서 식별자만 저장).
 * 외부 API는 @MockitoBean BookSearchClient가 대신한다 (실제 YES24 호출 없음).
 * BookInfoService 캐시는 컨텍스트에서 공유되고 "상품 없음"도 캐시하므로 테스트마다 서로 다른 itemId를 쓴다.
 * CSRF는 CsrfLogoutTest와 같이 GET으로 XSRF-TOKEN 쿠키를 받아 같은 값을 헤더로 보낸다 (csrf() 헬퍼 미사용).
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
class MyBookApiTest {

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

	@MockitoBean
	BookSearchClient bookSearchClient;

	@AfterEach
	void cleanUp() {
		// FK 순서: reading_cycle -> user_book -> book -> users (READING으로 담으면 회독 1이 생긴다, #16)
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

	private Cookie csrfCookie(Long memberId) throws Exception {
		Cookie xsrf = mockMvc.perform(get("/api/me").with(login(memberId)))
			.andExpect(status().isOk())
			.andReturn()
			.getResponse()
			.getCookie(CSRF_COOKIE);
		assertThat(xsrf).isNotNull();
		return xsrf;
	}

	/** 로그인 + CSRF 쿠키·헤더를 갖춘 POST */
	private ResultActions add(Long memberId, String json) throws Exception {
		Cookie xsrf = csrfCookie(memberId);
		return mockMvc.perform(post(PATH).with(login(memberId))
			.cookie(xsrf)
			.header(CSRF_HEADER, xsrf.getValue())
			.contentType(MediaType.APPLICATION_JSON)
			.content(json));
	}

	private int bookRows() {
		return jdbcTemplate.queryForObject("SELECT COUNT(*) FROM book", Integer.class);
	}

	private int userBookRows() {
		return jdbcTemplate.queryForObject("SELECT COUNT(*) FROM user_book", Integer.class);
	}

	// --- 정상 ---

	@Test
	void 새_책을_담으면_201이고_book에는_식별자만_user_book에는_로그인_사용자로_저장된다() throws Exception {
		Long memberId = member("add-new");
		given(bookSearchClient.findByItemId(913000001L)).willReturn(Optional.of(book(913000001L, "9780000130010")));

		String body = add(memberId, "{\"itemId\":913000001,\"status\":\"READING\"}")
			.andExpect(status().isCreated())
			.andExpect(jsonPath("$.userBookId").isNumber())
			.andExpect(jsonPath("$.bookId").isNumber())
			.andExpect(jsonPath("$.itemId").value(913000001L))
			.andExpect(jsonPath("$.status").value("READING"))
			.andReturn()
			.getResponse()
			.getContentAsString(StandardCharsets.UTF_8);

		// 응답에 상품 정보(제목 등)가 없다
		Map<String, Object> json = jsonMapper.readValue(body, new TypeReference<>() {
		});
		assertThat(json).containsOnlyKeys("userBookId", "bookId", "itemId", "status");

		Map<String, Object> bookRow = jdbcTemplate.queryForMap("SELECT * FROM book");
		assertThat(bookRow.get("source")).isEqualTo("YES24");
		assertThat(bookRow.get("isbn13")).isEqualTo("9780000130010");
		assertThat(((Number) bookRow.get("yes24_item_id")).longValue()).isEqualTo(913000001L);
		assertThat(bookRow.get("owner_user_id")).isNull();
		assertThat(bookRow.get("custom_title")).isNull();
		assertThat(bookRow.get("custom_author")).isNull();
		assertThat(bookRow.get("custom_page_count")).isNull();
		assertThat(bookRow.get("custom_spine_color")).isNull();
		assertThat(((Number) bookRow.get("id")).longValue()).isEqualTo(((Number) json.get("bookId")).longValue());

		Map<String, Object> userBookRow = jdbcTemplate.queryForMap("SELECT * FROM user_book");
		assertThat(((Number) userBookRow.get("user_id")).longValue()).isEqualTo(memberId);
		assertThat(((Number) userBookRow.get("book_id")).longValue()).isEqualTo(((Number) json.get("bookId")).longValue());
		assertThat(userBookRow.get("status")).isEqualTo("READING");
		assertThat(((Number) userBookRow.get("id")).longValue())
			.isEqualTo(((Number) json.get("userBookId")).longValue());
	}

	@Test
	void 다른_사용자가_같은_책을_담으면_book_행을_재사용하고_YES24를_부르지_않는다() throws Exception {
		Long first = member("reuse-1");
		Long second = member("reuse-2");
		given(bookSearchClient.findByItemId(913000002L)).willReturn(Optional.of(book(913000002L, "9780000130027")));
		add(first, "{\"itemId\":913000002}").andExpect(status().isCreated());
		clearInvocations(bookSearchClient);

		add(second, "{\"itemId\":913000002}").andExpect(status().isCreated());

		verify(bookSearchClient, never()).findByItemId(anyLong());
		assertThat(bookRows()).isEqualTo(1);
		assertThat(userBookRows()).isEqualTo(2);
	}

	@Test
	void 같은_사용자가_같은_책을_다시_담으면_409이고_user_book은_1행이다() throws Exception {
		Long memberId = member("dup-1");
		given(bookSearchClient.findByItemId(913000003L)).willReturn(Optional.of(book(913000003L, "9780000130034")));
		add(memberId, "{\"itemId\":913000003}").andExpect(status().isCreated());
		clearInvocations(bookSearchClient);

		add(memberId, "{\"itemId\":913000003,\"status\":\"READING\"}")
			.andExpect(status().isConflict())
			.andExpect(jsonPath("$.status").value(409))
			.andExpect(jsonPath("$.code").value("ALREADY_IN_SHELF"));

		verify(bookSearchClient, never()).findByItemId(anyLong());
		assertThat(bookRows()).isEqualTo(1);
		assertThat(userBookRows()).isEqualTo(1);
		assertThat(jdbcTemplate.queryForObject("SELECT status FROM user_book", String.class)).isEqualTo("WISH");
	}

	// --- 상태 값 ---

	@Test
	void status를_생략하면_WISH() throws Exception {
		Long memberId = member("status-omit");
		given(bookSearchClient.findByItemId(913000004L)).willReturn(Optional.of(book(913000004L, "9790000130041")));

		add(memberId, "{\"itemId\":913000004}")
			.andExpect(status().isCreated())
			.andExpect(jsonPath("$.status").value("WISH"));

		assertThat(jdbcTemplate.queryForObject("SELECT status FROM user_book", String.class)).isEqualTo("WISH");
	}

	@Test
	void status를_null로_보내면_WISH() throws Exception {
		Long memberId = member("status-null");
		given(bookSearchClient.findByItemId(913000005L)).willReturn(Optional.of(book(913000005L, "9780000130058")));

		add(memberId, "{\"itemId\":913000005,\"status\":null}")
			.andExpect(status().isCreated())
			.andExpect(jsonPath("$.status").value("WISH"));
	}

	@ParameterizedTest
	@ValueSource(strings = { "DONE", "PAUSED" })
	void 처음_담을_때_DONE_PAUSED는_400이고_YES24를_부르지_않는다(String status) throws Exception {
		Long memberId = member("status-" + status);

		add(memberId, "{\"itemId\":913000006,\"status\":\"" + status + "\"}")
			.andExpect(status().isBadRequest())
			.andExpect(jsonPath("$.status").value(400))
			.andExpect(jsonPath("$.code").value("INVALID_REQUEST"));

		verifyNoInteractions(bookSearchClient);
		assertThat(bookRows()).isZero();
		assertThat(userBookRows()).isZero();
	}

	@ParameterizedTest
	@ValueSource(strings = { "{}", "{\"itemId\":null}", "{\"itemId\":0}", "{\"itemId\":-1}" })
	void itemId가_없거나_1보다_작으면_400(String json) throws Exception {
		Long memberId = member("item-invalid");

		add(memberId, json)
			.andExpect(status().isBadRequest())
			.andExpect(jsonPath("$.code").value("INVALID_REQUEST"));

		verifyNoInteractions(bookSearchClient);
	}

	/** 역직렬화 단계 실패 (HttpMessageNotReadableException) */
	@ParameterizedTest
	@ValueSource(strings = { "{\"itemId\":913000007,\"status\":\"FOO\"}", "{\"itemId\":913000007,\"status\":\"wish\"}",
			"{\"itemId\":\"abc\"}", "{\"itemId\":", "" })
	void 읽을_수_없는_본문은_400(String json) throws Exception {
		Long memberId = member("unreadable");

		add(memberId, json)
			.andExpect(status().isBadRequest())
			.andExpect(jsonPath("$.status").value(400))
			.andExpect(jsonPath("$.code").value("INVALID_REQUEST"));

		verifyNoInteractions(bookSearchClient);
	}

	// --- 클라이언트 값을 믿지 않음 ---

	@Test
	void 본문의_isbn13_title_userId는_무시하고_서버가_확인한_isbn13과_로그인_사용자로_저장한다() throws Exception {
		Long memberId = member("ignore-me");
		Long other = member("ignore-other");
		given(bookSearchClient.findByItemId(913000008L)).willReturn(Optional.of(book(913000008L, "9780000130089")));

		add(memberId, "{\"itemId\":913000008,\"isbn13\":\"9799999999999\",\"title\":\"가짜 제목\",\"userId\":" + other
				+ ",\"source\":\"CUSTOM\"}")
			.andExpect(status().isCreated());

		Map<String, Object> bookRow = jdbcTemplate.queryForMap("SELECT * FROM book");
		assertThat(bookRow.get("isbn13")).isEqualTo("9780000130089");
		assertThat(bookRow.get("source")).isEqualTo("YES24");
		assertThat(bookRow.get("custom_title")).isNull();
		assertThat(jdbcTemplate.queryForObject("SELECT user_id FROM user_book", Long.class)).isEqualTo(memberId);
	}

	// --- YES24 확인 실패 ---

	@Test
	void YES24에_없는_상품이면_404이고_DB_변화가_없다() throws Exception {
		Long memberId = member("not-found");
		given(bookSearchClient.findByItemId(913000009L)).willReturn(Optional.empty());

		add(memberId, "{\"itemId\":913000009}")
			.andExpect(status().isNotFound())
			.andExpect(jsonPath("$.status").value(404))
			.andExpect(jsonPath("$.code").value("BOOK_NOT_FOUND"));

		assertThat(bookRows()).isZero();
		assertThat(userBookRows()).isZero();
	}

	@Test
	void ISBN이_978_979가_아닌_상품이면_404이고_DB_변화가_없다() throws Exception {
		Long memberId = member("goods");
		// 운영 클라이언트는 굿즈를 empty로 거르지만, 서버가 한 번 더 확인하는지 본다
		given(bookSearchClient.findByItemId(913000010L)).willReturn(Optional.of(book(913000010L, "8800000130100")));

		add(memberId, "{\"itemId\":913000010}")
			.andExpect(status().isNotFound())
			.andExpect(jsonPath("$.code").value("BOOK_NOT_FOUND"));

		assertThat(bookRows()).isZero();
		assertThat(userBookRows()).isZero();
	}

	@Test
	void YES24_한도_초과면_503이고_DB_변화가_없다() throws Exception {
		Long memberId = member("rate");
		given(bookSearchClient.findByItemId(913000011L))
			.willThrow(new BookSearchRateLimitException(RateLimitScope.PER_SECOND));

		add(memberId, "{\"itemId\":913000011}")
			.andExpect(status().isServiceUnavailable())
			.andExpect(jsonPath("$.status").value(503))
			.andExpect(jsonPath("$.code").value("BOOK_SEARCH_RATE_LIMITED"));

		assertThat(bookRows()).isZero();
		assertThat(userBookRows()).isZero();
	}

	@Test
	void YES24_장애면_503이고_DB_변화가_없다() throws Exception {
		Long memberId = member("unavailable");
		given(bookSearchClient.findByItemId(913000012L)).willThrow(new BookSearchUnavailableException());

		add(memberId, "{\"itemId\":913000012}")
			.andExpect(status().isServiceUnavailable())
			.andExpect(jsonPath("$.code").value("BOOK_SEARCH_UNAVAILABLE"));

		assertThat(bookRows()).isZero();
		assertThat(userBookRows()).isZero();
	}

	// --- 보안 ---

	@Test
	void 로그인_없이_담으면_401이고_YES24를_부르지_않는다() throws Exception {
		// CsrfFilter가 인가보다 먼저 돌므로, 로그인 여부를 보려면 유효한 CSRF 쿠키·헤더를 갖춘 비로그인 요청이어야 한다
		Cookie xsrf = mockMvc.perform(get("/api/me")).andReturn().getResponse().getCookie(CSRF_COOKIE);
		assertThat(xsrf).isNotNull();

		mockMvc.perform(post(PATH).cookie(xsrf)
			.header(CSRF_HEADER, xsrf.getValue())
			.contentType(MediaType.APPLICATION_JSON)
			.content("{\"itemId\":913000013}"))
			.andExpect(status().isUnauthorized())
			.andExpect(jsonPath("$.code").value("UNAUTHORIZED"));

		verifyNoInteractions(bookSearchClient);
		assertThat(bookRows()).isZero();
	}

	@Test
	void CSRF_토큰_없이_담으면_403이고_YES24를_부르지_않는다() throws Exception {
		Long memberId = member("no-csrf");

		mockMvc.perform(post(PATH).with(login(memberId))
			.contentType(MediaType.APPLICATION_JSON)
			.content("{\"itemId\":913000014}"))
			.andExpect(status().isForbidden())
			.andExpect(jsonPath("$.code").value("INVALID_CSRF_TOKEN"));

		verifyNoInteractions(bookSearchClient);
		assertThat(bookRows()).isZero();
		assertThat(userBookRows()).isZero();
	}

}
