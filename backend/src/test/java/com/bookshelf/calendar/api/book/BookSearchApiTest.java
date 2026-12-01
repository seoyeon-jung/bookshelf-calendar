package com.bookshelf.calendar.api.book;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.BDDMockito.given;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.oauth2Login;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.bookshelf.calendar.TestcontainersConfiguration;
import com.bookshelf.calendar.auth.LoginMember;
import com.bookshelf.calendar.external.booksearch.BookSearchClient;
import com.bookshelf.calendar.external.booksearch.BookSearchRateLimitException;
import com.bookshelf.calendar.external.booksearch.BookSearchRequestRejectedException;
import com.bookshelf.calendar.external.booksearch.BookSearchResult;
import com.bookshelf.calendar.external.booksearch.BookSearchUnavailableException;
import com.bookshelf.calendar.external.booksearch.BookSummary;
import com.bookshelf.calendar.external.booksearch.RateLimitScope;
import jakarta.servlet.http.Cookie;
import java.time.LocalDate;
import java.util.List;
import java.util.stream.Stream;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.MethodSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.request.RequestPostProcessor;

/**
 * GET /api/books/search: 보안, 입력 검증, 전역 오류 응답, 캐시, DB 미저장.
 * 외부 API는 @MockitoBean으로 바꾼 BookSearchClient가 대신한다 (실제 YES24 호출 없음).
 * 검색 결과 캐시는 컨텍스트에서 공유되므로 테스트마다 서로 다른 검색어를 쓴다.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
class BookSearchApiTest {

	private static final String PATH = "/api/books/search";

	@Autowired
	MockMvc mockMvc;

	@Autowired
	JdbcTemplate jdbcTemplate;

	@MockitoBean
	BookSearchClient bookSearchClient;

	private static RequestPostProcessor login() {
		return oauth2Login().oauth2User(new LoginMember(1L));
	}

	private static BookSummary book(long itemId, String isbn13) {
		return new BookSummary(itemId, isbn13, "샘플 도서 " + itemId, "샘플 부제", "테스트 저자", "테스트출판사",
				LocalDate.of(2026, 1, 1), 150, 130, 200, 15, "국내도서-소설", "https://image.yes24.com/goods/" + itemId + "/L",
				"https://image.yes24.com/goods/" + itemId + "/SIDE/L", "https://www.yes24.com/product/goods/" + itemId);
	}

	private static BookSearchResult twoBooks(int page, int size, int totalCount) {
		return new BookSearchResult(List.of(book(900000101L, "9780000001016"), book(900000102L, "9790000001022")), page,
				size, totalCount);
	}

	private static MockHttpServletRequestBuilder search(String query, String page, String size) {
		MockHttpServletRequestBuilder request = get(PATH);
		if (query != null) {
			request.param("query", query);
		}
		if (page != null) {
			request.param("page", page);
		}
		if (size != null) {
			request.param("size", size);
		}
		return request;
	}

	// --- 보안 ---

	@Test
	void 로그인_없이_호출하면_401_JSON이고_외부_호출이_없다() throws Exception {
		mockMvc.perform(search("데미안", null, null))
			.andExpect(status().isUnauthorized())
			.andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_JSON))
			.andExpect(jsonPath("$.status").value(401))
			.andExpect(jsonPath("$.code").value("UNAUTHORIZED"));

		verifyNoInteractions(bookSearchClient);
	}

	// --- 정상 응답 ---

	@Test
	void 검색_결과를_API_전용_DTO로_돌려준다() throws Exception {
		given(bookSearchClient.search("dto 확인", 1, 2)).willReturn(twoBooks(1, 2, 5));

		mockMvc.perform(search("  DTO   확인 ", "1", "2").with(login()))
			.andExpect(status().isOk())
			.andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_JSON))
			.andExpect(jsonPath("$.items.length()").value(2))
			.andExpect(jsonPath("$.items[0].itemId").value(900000101L))
			.andExpect(jsonPath("$.items[0].isbn13").value("9780000001016"))
			.andExpect(jsonPath("$.items[0].title").value("샘플 도서 900000101"))
			.andExpect(jsonPath("$.items[0].subTitle").value("샘플 부제"))
			.andExpect(jsonPath("$.items[0].author").value("테스트 저자"))
			.andExpect(jsonPath("$.items[0].publisher").value("테스트출판사"))
			.andExpect(jsonPath("$.items[0].publishDate").value("2026-01-01"))
			.andExpect(jsonPath("$.items[0].pages").value(150))
			.andExpect(jsonPath("$.items[0].coverUrl").value("https://image.yes24.com/goods/900000101/L"))
			.andExpect(jsonPath("$.items[0].detailUrl").value("https://www.yes24.com/product/goods/900000101"))
			// 판형·책등·분류는 검색 API 계약에 넣지 않는다
			.andExpect(jsonPath("$.items[0].width").doesNotExist())
			.andExpect(jsonPath("$.items[0].length").doesNotExist())
			.andExpect(jsonPath("$.items[0].height").doesNotExist())
			.andExpect(jsonPath("$.items[0].spineUrl").doesNotExist())
			.andExpect(jsonPath("$.items[0].category").doesNotExist())
			.andExpect(jsonPath("$.page").value(1))
			.andExpect(jsonPath("$.size").value(2))
			.andExpect(jsonPath("$.totalCount").value(5))
			.andExpect(jsonPath("$.hasNext").value(true))
			.andExpect(jsonPath("$.attribution.text").value("도서 정보 제공: 예스24"))
			.andExpect(jsonPath("$.attribution.url").value("https://www.yes24.com"));
	}

	@Test
	void 마지막_페이지면_hasNext가_false다() throws Exception {
		given(bookSearchClient.search("마지막 페이지", 3, 2)).willReturn(twoBooks(3, 2, 6));

		mockMvc.perform(search("마지막 페이지", "3", "2").with(login()))
			.andExpect(status().isOk())
			.andExpect(jsonPath("$.hasNext").value(false));
	}

	@Test
	void page와_size를_생략하면_1과_20이다() throws Exception {
		given(bookSearchClient.search("기본값", 1, 20)).willReturn(twoBooks(1, 20, 2));

		mockMvc.perform(search("기본값", null, null).with(login()))
			.andExpect(status().isOk())
			.andExpect(jsonPath("$.page").value(1))
			.andExpect(jsonPath("$.size").value(20));

		verify(bookSearchClient).search("기본값", 1, 20);
	}

	@Test
	void 같은_검색어를_대소문자_공백만_바꿔_두_번_호출하면_외부_호출은_1번이다() throws Exception {
		given(bookSearchClient.search("cache once", 1, 20)).willReturn(twoBooks(1, 20, 2));

		mockMvc.perform(search("Cache Once", null, null).with(login())).andExpect(status().isOk());
		mockMvc.perform(search("  cache   ONCE ", null, null).with(login())).andExpect(status().isOk());

		verify(bookSearchClient, times(1)).search(anyString(), anyInt(), anyInt());
	}

	@Test
	void 다른_page는_별도로_캐시한다() throws Exception {
		given(bookSearchClient.search("page cache", 1, 20)).willReturn(twoBooks(1, 20, 60));
		given(bookSearchClient.search("page cache", 2, 20)).willReturn(twoBooks(2, 20, 60));

		mockMvc.perform(search("page cache", "1", null).with(login())).andExpect(status().isOk());
		mockMvc.perform(search("page cache", "2", null).with(login())).andExpect(status().isOk());
		mockMvc.perform(search("page cache", "1", null).with(login())).andExpect(status().isOk());

		verify(bookSearchClient, times(1)).search("page cache", 1, 20);
		verify(bookSearchClient, times(1)).search("page cache", 2, 20);
	}

	@Test
	void 검색_결과는_DB에_저장되지_않는다() throws Exception {
		given(bookSearchClient.search("db 미저장", 1, 20)).willReturn(twoBooks(1, 20, 2));
		Integer before = jdbcTemplate.queryForObject("select count(*) from book", Integer.class);

		mockMvc.perform(search("db 미저장", null, null).with(login())).andExpect(status().isOk());

		Integer after = jdbcTemplate.queryForObject("select count(*) from book", Integer.class);
		assertThat(after).isEqualTo(before);
	}

	// --- 입력 검증: 400 + ErrorResponse, 외부 호출 없음 ---

	static Stream<Arguments> invalidRequests() {
		return Stream.of(
				Arguments.of("검색어 없음", null, null, null),
				Arguments.of("빈 검색어", "", null, null),
				Arguments.of("공백만", "   ", null, null),
				Arguments.of("101자", "가".repeat(101), null, null),
				Arguments.of("page 0", "데미안", "0", null),
				Arguments.of("page 101", "데미안", "101", null),
				Arguments.of("page 숫자 아님", "데미안", "abc", null),
				Arguments.of("size 0", "데미안", null, "0"),
				Arguments.of("size 51", "데미안", null, "51"),
				Arguments.of("size 숫자 아님", "데미안", null, "many"));
	}

	@ParameterizedTest(name = "{0}")
	@MethodSource("invalidRequests")
	void 잘못된_입력은_400_INVALID_REQUEST(String name, String query, String page, String size) throws Exception {
		mockMvc.perform(search(query, page, size).with(login()))
			.andExpect(status().isBadRequest())
			.andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_JSON))
			.andExpect(jsonPath("$.status").value(400))
			.andExpect(jsonPath("$.code").value("INVALID_REQUEST"))
			.andExpect(jsonPath("$.message").value("요청 값이 올바르지 않습니다."));

		verifyNoInteractions(bookSearchClient);
	}

	@Test
	void 검색어_100자는_허용한다() throws Exception {
		String query = "가".repeat(100);
		given(bookSearchClient.search(query, 1, 20)).willReturn(BookSearchResult.empty(1, 20));

		mockMvc.perform(search(query, null, null).with(login())).andExpect(status().isOk());
	}

	@Test
	void page_100과_size_50은_허용한다() throws Exception {
		given(bookSearchClient.search("경계값", 100, 50)).willReturn(BookSearchResult.empty(100, 50));

		mockMvc.perform(search("경계값", "100", "50").with(login()))
			.andExpect(status().isOk())
			.andExpect(jsonPath("$.items.length()").value(0))
			.andExpect(jsonPath("$.hasNext").value(false));
	}

	// --- 외부 API 실패: 503/500 + ErrorResponse, 내부 정보 없음 ---

	@Test
	void 한도_초과는_503_BOOK_SEARCH_RATE_LIMITED() throws Exception {
		given(bookSearchClient.search("한도 초과", 1, 20))
			.willThrow(new BookSearchRateLimitException(RateLimitScope.DAILY));

		String body = mockMvc.perform(search("한도 초과", null, null).with(login()))
			.andExpect(status().isServiceUnavailable())
			.andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_JSON))
			.andExpect(jsonPath("$.status").value(503))
			.andExpect(jsonPath("$.code").value("BOOK_SEARCH_RATE_LIMITED"))
			.andExpect(jsonPath("$.message").value("도서 검색이 잠시 많습니다. 잠시 후 다시 시도해 주세요."))
			.andReturn()
			.getResponse()
			.getContentAsString();

		// YES24 내부 오류 코드(RATE_001/002)·한도 종류가 새지 않는다. 공개 코드 BOOK_SEARCH_RATE_LIMITED는 의도한 값이다
		assertThat(body).doesNotContain("DAILY", "RATE_001", "RATE_002", "YES24", "yes24", "Exception");
	}

	@Test
	void 외부_장애는_503_BOOK_SEARCH_UNAVAILABLE() throws Exception {
		given(bookSearchClient.search("외부 장애", 1, 20)).willThrow(new BookSearchUnavailableException());

		String body = mockMvc.perform(search("외부 장애", null, null).with(login()))
			.andExpect(status().isServiceUnavailable())
			.andExpect(jsonPath("$.status").value(503))
			.andExpect(jsonPath("$.code").value("BOOK_SEARCH_UNAVAILABLE"))
			.andExpect(jsonPath("$.message").value("도서 정보를 잠시 불러올 수 없습니다."))
			.andReturn()
			.getResponse()
			.getContentAsString();

		assertThat(body).doesNotContain("YES24", "yes24", "Exception");
	}

	@Test
	void 요청_거부_키_설정_오류는_500_INTERNAL_ERROR이고_원인을_드러내지_않는다() throws Exception {
		given(bookSearchClient.search("요청 거부", 1, 20)).willThrow(new BookSearchRequestRejectedException("AUTH_002"));

		String body = mockMvc.perform(search("요청 거부", null, null).with(login()))
			.andExpect(status().isInternalServerError())
			.andExpect(jsonPath("$.status").value(500))
			.andExpect(jsonPath("$.code").value("INTERNAL_ERROR"))
			.andExpect(jsonPath("$.message").value("일시적인 오류가 발생했습니다."))
			.andReturn()
			.getResponse()
			.getContentAsString();

		assertThat(body).doesNotContain("AUTH", "키", "YES24", "Exception");
	}

	@Test
	void 예상하지_못한_예외는_500_INTERNAL_ERROR이고_메시지를_드러내지_않는다() throws Exception {
		given(bookSearchClient.search("예상 못한 오류", 1, 20)).willThrow(new IllegalStateException("내부 상세 정보"));

		String body = mockMvc.perform(search("예상 못한 오류", null, null).with(login()))
			.andExpect(status().isInternalServerError())
			.andExpect(jsonPath("$.code").value("INTERNAL_ERROR"))
			.andReturn()
			.getResponse()
			.getContentAsString();

		assertThat(body).doesNotContain("내부 상세 정보", "IllegalStateException");
	}

	// --- 다른 MVC 오류가 500으로 바뀌지 않는지 ---

	@Test
	void 지원하지_않는_메서드는_405_METHOD_NOT_ALLOWED() throws Exception {
		// csrf() 헬퍼는 공유 컨텍스트의 CsrfFilter 저장소를 바꾸고 되돌리지 않아 다른 테스트의 쿠키 CSRF를 깨뜨린다.
		// 브라우저와 같이 GET으로 XSRF-TOKEN 쿠키를 받아 같은 값을 헤더로 보낸다 (CsrfLogoutTest와 같은 흐름)
		Cookie xsrf = mockMvc.perform(get("/api/me")).andReturn().getResponse().getCookie("XSRF-TOKEN");
		assertThat(xsrf).isNotNull();

		mockMvc.perform(post(PATH).param("query", "데미안").with(login()).cookie(xsrf).header("X-XSRF-TOKEN", xsrf.getValue()))
			.andExpect(status().isMethodNotAllowed())
			.andExpect(jsonPath("$.status").value(405))
			.andExpect(jsonPath("$.code").value("METHOD_NOT_ALLOWED"));
	}

	@Test
	void 없는_경로는_404_NOT_FOUND() throws Exception {
		mockMvc.perform(get("/api/no-such-path").with(login()))
			.andExpect(status().isNotFound())
			.andExpect(jsonPath("$.status").value(404))
			.andExpect(jsonPath("$.code").value("NOT_FOUND"));
	}

}
