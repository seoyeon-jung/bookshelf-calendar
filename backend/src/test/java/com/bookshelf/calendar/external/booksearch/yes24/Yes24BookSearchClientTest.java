package com.bookshelf.calendar.external.booksearch.yes24;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.header;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.method;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withStatus;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withTooManyRequests;

import com.bookshelf.calendar.external.booksearch.BookSearchClient;
import com.bookshelf.calendar.external.booksearch.BookSearchRateLimitException;
import com.bookshelf.calendar.external.booksearch.BookSearchRequestRejectedException;
import com.bookshelf.calendar.external.booksearch.BookSearchResult;
import com.bookshelf.calendar.external.booksearch.BookSearchUnavailableException;
import com.bookshelf.calendar.external.booksearch.BookSummary;
import com.bookshelf.calendar.external.booksearch.RateLimitScope;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.LocalDate;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestClient;

/**
 * YES24 상품 검색 클라이언트 단위 테스트. 실제 YES24는 호출하지 않는다.
 * MockRestServiceServer가 RestClient의 요청 팩토리를 가로채 요청 URL·헤더를 검증하고 준비된 응답을 돌려준다.
 * 응답 본문: 성공은 src/test/resources/yes24/*.json 샘플(가짜 값), 실패는 YES24 문서의 실패 구조를 인라인으로.
 */
class Yes24BookSearchClientTest {

	private static final String BASE_URL = "https://apis.yes24.com/v1";
	private static final String TEST_KEY = "test-key";
	/** "데미안"의 UTF-8 퍼센트 인코딩 (샘플 apiLink와 같은 값) */
	private static final String ENCODED_DEMIAN = "%EB%8D%B0%EB%AF%B8%EC%95%88";

	private MockRestServiceServer server;

	private BookSearchClient client(String apiKey) {
		RestClient.Builder builder = RestClient.builder();
		server = MockRestServiceServer.bindTo(builder).build();
		Yes24Properties properties = new Yes24Properties(BASE_URL, apiKey, Duration.ofSeconds(2), Duration.ofSeconds(3));
		return new Yes24BookSearchClient(builder, properties);
	}

	private BookSearchClient client() {
		return client(TEST_KEY);
	}

	private static String searchUrl(String encodedQuery, int page, int pageSize) {
		return BASE_URL + "/goods/itemList?query=" + encodedQuery + "&category=BOOK&detail=Y&page=" + page
				+ "&pageSize=" + pageSize;
	}

	private static String sample(String name) {
		try (InputStream in = Yes24BookSearchClientTest.class.getResourceAsStream("/yes24/" + name)) {
			return new String(in.readAllBytes(), StandardCharsets.UTF_8);
		}
		catch (IOException e) {
			throw new IllegalStateException(e);
		}
	}

	private static String failure(String errorCode) {
		return "{\"success\":false,\"errorCode\":\"" + errorCode + "\",\"message\":\"오류\",\"data\":null}";
	}

	// --- 요청: 인코딩·헤더·파라미터 ---

	@Test
	void 한글_검색어는_UTF8로_퍼센트_인코딩되어_요청된다() {
		BookSearchClient client = client();
		server.expect(requestTo(searchUrl(ENCODED_DEMIAN, 1, 3)))
			.andExpect(method(HttpMethod.GET))
			.andRespond(withSuccess(sample("yes24-sample-ko.json"), MediaType.APPLICATION_JSON));

		client.search("데미안", 1, 3);

		server.verify();
	}

	@Test
	void 특수문자_검색어는_쿼리_구분자로_해석되지_않게_인코딩된다() {
		BookSearchClient client = client();
		// '+'가 그대로 가면 서버가 공백으로, '&'가 그대로 가면 파라미터 구분자로 해석한다
		server.expect(requestTo(searchUrl("C%2B%2B%20%26%20%EC%9E%90%EB%B0%94", 2, 20)))
			.andRespond(withSuccess(sample("yes24-sample-en.json"), MediaType.APPLICATION_JSON));

		client.search("C++ & 자바", 2, 20);

		server.verify();
	}

	@Test
	void 요청에_X_Api_Key_헤더가_포함된다() {
		BookSearchClient client = client();
		server.expect(requestTo(searchUrl(ENCODED_DEMIAN, 1, 3)))
			.andExpect(header("X-Api-Key", TEST_KEY))
			.andRespond(withSuccess(sample("yes24-sample-ko.json"), MediaType.APPLICATION_JSON));

		client.search("데미안", 1, 3);

		server.verify();
	}

	// --- 응답 변환·필터 ---

	@Test
	void 샘플_응답을_내부_DTO로_변환한다() {
		BookSearchClient client = client();
		server.expect(requestTo(searchUrl(ENCODED_DEMIAN, 1, 3)))
			.andRespond(withSuccess(sample("yes24-sample-ko.json"), MediaType.APPLICATION_JSON));

		BookSearchResult result = client.search("데미안", 1, 3);

		assertThat(result.page()).isEqualTo(1);
		assertThat(result.pageSize()).isEqualTo(3);
		assertThat(result.totalCount()).isEqualTo(404);

		BookSummary first = result.items().get(0);
		assertThat(first.itemId()).isEqualTo(900000101L);
		assertThat(first.isbn13()).isEqualTo("9780000001016");
		assertThat(first.title()).isEqualTo("샘플 도서 101");
		assertThat(first.subTitle()).isNull();
		assertThat(first.author()).isEqualTo("테스트 저자 101 저");
		assertThat(first.publisher()).isEqualTo("테스트출판사");
		assertThat(first.publishDate()).isEqualTo(LocalDate.of(2026, 1, 1));
		assertThat(first.pages()).isEqualTo(150);
		assertThat(first.width()).isEqualTo(130);
		assertThat(first.length()).isEqualTo(200);
		assertThat(first.height()).isEqualTo(15);
		assertThat(first.category()).isEqualTo("국내도서-소설/시/희곡");
		assertThat(first.coverUrl()).isEqualTo("https://image.yes24.com/goods/900000101/L");
		assertThat(first.spineUrl()).isEqualTo("https://image.yes24.com/goods/900000101/SIDE/L");
		assertThat(first.detailUrl()).isEqualTo("https://www.yes24.com/product/goods/900000101");

		BookSummary second = result.items().get(1);
		assertThat(second.itemId()).isEqualTo(900000102L);
		assertThat(second.isbn13()).isEqualTo("9790000001022");
		assertThat(second.subTitle()).isEqualTo("샘플 부제 102");
		assertThat(second.pages()).isEqualTo(270);
		assertThat(second.height()).isEqualTo(20);
	}

	@Test
	void ISBN13이_978_979로_시작하지_않는_굿즈는_제외한다() {
		BookSearchClient client = client();
		server.expect(requestTo(searchUrl(ENCODED_DEMIAN, 1, 3)))
			.andRespond(withSuccess(sample("yes24-sample-ko.json"), MediaType.APPLICATION_JSON));

		BookSearchResult result = client.search("데미안", 1, 3);

		// 샘플 3건 중 3번째(isbn13 880...)는 굿즈
		assertThat(result.items()).extracting(BookSummary::isbn13)
			.containsExactly("9780000001016", "9790000001022");
		// totalCount는 필터 전 원본 값
		assertThat(result.totalCount()).isEqualTo(404);
	}

	@Test
	void 영문_검색_샘플도_변환한다() {
		BookSearchClient client = client();
		server.expect(requestTo(searchUrl("java", 1, 3)))
			.andRespond(withSuccess(sample("yes24-sample-en.json"), MediaType.APPLICATION_JSON));

		BookSearchResult result = client.search("java", 1, 3);

		assertThat(result.items()).extracting(BookSummary::itemId)
			.containsExactly(900000201L, 900000202L, 900000203L);
		assertThat(result.items().get(0).title()).isEqualTo("샘플 도서 201");
		assertThat(result.totalCount()).isEqualTo(1669);
	}

	// --- 오류 분기: errorCode 우선 ---

	@Test
	void SEARCH_001_검색_결과_없음은_예외가_아니라_빈_결과다() {
		BookSearchClient client = client();
		server.expect(requestTo(searchUrl(ENCODED_DEMIAN, 1, 20)))
			.andRespond(withStatus(HttpStatus.NOT_FOUND).contentType(MediaType.APPLICATION_JSON)
				.body(failure("SEARCH_001")));

		BookSearchResult result = client.search("데미안", 1, 20);

		assertThat(result.items()).isEmpty();
		assertThat(result.totalCount()).isZero();
		assertThat(result.page()).isEqualTo(1);
		assertThat(result.pageSize()).isEqualTo(20);
	}

	@Test
	void SEARCH_002_검색_엔진_오류는_장애_예외다() {
		BookSearchClient client = client();
		server.expect(requestTo(searchUrl(ENCODED_DEMIAN, 1, 20)))
			.andRespond(withStatus(HttpStatus.NOT_FOUND).contentType(MediaType.APPLICATION_JSON)
				.body(failure("SEARCH_002")));

		assertThatThrownBy(() -> client.search("데미안", 1, 20)).isInstanceOf(BookSearchUnavailableException.class);
	}

	@Test
	void RATE_001_초당_한도_초과는_PER_SECOND_호출_한도_예외다() {
		BookSearchClient client = client();
		server.expect(requestTo(searchUrl(ENCODED_DEMIAN, 1, 20)))
			.andRespond(withTooManyRequests().contentType(MediaType.APPLICATION_JSON).body(failure("RATE_001")));

		assertThatThrownBy(() -> client.search("데미안", 1, 20))
			.isInstanceOfSatisfying(BookSearchRateLimitException.class,
					e -> assertThat(e.getScope()).isEqualTo(RateLimitScope.PER_SECOND));
	}

	@Test
	void RATE_002_일일_한도_초과는_DAILY_호출_한도_예외다() {
		BookSearchClient client = client();
		server.expect(requestTo(searchUrl(ENCODED_DEMIAN, 1, 20)))
			.andRespond(withTooManyRequests().contentType(MediaType.APPLICATION_JSON).body(failure("RATE_002")));

		assertThatThrownBy(() -> client.search("데미안", 1, 20))
			.isInstanceOfSatisfying(BookSearchRateLimitException.class,
					e -> assertThat(e.getScope()).isEqualTo(RateLimitScope.DAILY));
	}

	@Test
	void 본문_없는_429는_UNKNOWN_호출_한도_예외다() {
		BookSearchClient client = client();
		server.expect(requestTo(searchUrl(ENCODED_DEMIAN, 1, 20))).andRespond(withTooManyRequests());

		assertThatThrownBy(() -> client.search("데미안", 1, 20))
			.isInstanceOfSatisfying(BookSearchRateLimitException.class,
					e -> assertThat(e.getScope()).isEqualTo(RateLimitScope.UNKNOWN));
	}

	@Test
	void AUTH_오류는_요청_거부_예외이고_errorCode를_보관한다() {
		BookSearchClient client = client();
		server.expect(requestTo(searchUrl(ENCODED_DEMIAN, 1, 20)))
			.andRespond(withStatus(HttpStatus.UNAUTHORIZED).contentType(MediaType.APPLICATION_JSON)
				.body(failure("AUTH_002")));

		assertThatThrownBy(() -> client.search("데미안", 1, 20))
			.isInstanceOfSatisfying(BookSearchRequestRejectedException.class,
					e -> assertThat(e.getErrorCode()).isEqualTo("AUTH_002"));
	}

	@Test
	void PARAM_오류는_요청_거부_예외다() {
		BookSearchClient client = client();
		server.expect(requestTo(searchUrl(ENCODED_DEMIAN, 1, 20)))
			.andRespond(withStatus(HttpStatus.BAD_REQUEST).contentType(MediaType.APPLICATION_JSON)
				.body(failure("PARAM_001")));

		assertThatThrownBy(() -> client.search("데미안", 1, 20))
			.isInstanceOfSatisfying(BookSearchRequestRejectedException.class,
					e -> assertThat(e.getErrorCode()).isEqualTo("PARAM_001"));
	}

	@Test
	void 서버_5xx는_장애_예외다() {
		BookSearchClient client = client();
		server.expect(requestTo(searchUrl(ENCODED_DEMIAN, 1, 20)))
			.andRespond(withStatus(HttpStatus.INTERNAL_SERVER_ERROR).contentType(MediaType.APPLICATION_JSON)
				.body(failure("INTERNAL_ERROR")));

		assertThatThrownBy(() -> client.search("데미안", 1, 20)).isInstanceOf(BookSearchUnavailableException.class);
	}

	@Test
	void UPSTREAM_TIMEOUT_504는_장애_예외다() {
		BookSearchClient client = client();
		server.expect(requestTo(searchUrl(ENCODED_DEMIAN, 1, 20)))
			.andRespond(withStatus(HttpStatus.GATEWAY_TIMEOUT).contentType(MediaType.APPLICATION_JSON)
				.body(failure("UPSTREAM_TIMEOUT")));

		assertThatThrownBy(() -> client.search("데미안", 1, 20)).isInstanceOf(BookSearchUnavailableException.class);
	}

	@Test
	void JSON이_아닌_HTML_503_응답은_장애_예외다() {
		BookSearchClient client = client();
		server.expect(requestTo(searchUrl(ENCODED_DEMIAN, 1, 20)))
			.andRespond(withStatus(HttpStatus.SERVICE_UNAVAILABLE).contentType(MediaType.TEXT_HTML)
				.body("<html><body>Service Unavailable</body></html>"));

		assertThatThrownBy(() -> client.search("데미안", 1, 20)).isInstanceOf(BookSearchUnavailableException.class);
	}

	// --- 입력 검증: 요청을 보내지 않는다 (호출 한도 절약) ---

	@Test
	void 페이지_크기가_1보다_작으면_요청하지_않고_거부한다() {
		BookSearchClient client = client();

		assertThatThrownBy(() -> client.search("데미안", 1, 0)).isInstanceOf(IllegalArgumentException.class);
		server.verify();
	}

	@Test
	void 페이지_크기가_100을_넘으면_요청하지_않고_거부한다() {
		BookSearchClient client = client();

		assertThatThrownBy(() -> client.search("데미안", 1, 101)).isInstanceOf(IllegalArgumentException.class);
		server.verify();
	}

	@Test
	void 페이지_크기_100은_허용한다() {
		BookSearchClient client = client();
		server.expect(requestTo(searchUrl(ENCODED_DEMIAN, 1, 100)))
			.andRespond(withSuccess(sample("yes24-sample-ko.json"), MediaType.APPLICATION_JSON));

		client.search("데미안", 1, 100);

		server.verify();
	}

	@Test
	void 페이지가_1보다_작으면_요청하지_않고_거부한다() {
		BookSearchClient client = client();

		assertThatThrownBy(() -> client.search("데미안", 0, 20)).isInstanceOf(IllegalArgumentException.class);
		server.verify();
	}

	@Test
	void 빈_검색어는_요청하지_않고_거부한다() {
		BookSearchClient client = client();

		assertThatThrownBy(() -> client.search("  ", 1, 20)).isInstanceOf(IllegalArgumentException.class);
		assertThatThrownBy(() -> client.search(null, 1, 20)).isInstanceOf(IllegalArgumentException.class);
		server.verify();
	}

	@Test
	void API_키가_비어_있으면_요청하지_않고_요청_거부_예외다() {
		BookSearchClient client = client("");

		assertThatThrownBy(() -> client.search("데미안", 1, 20))
			.isInstanceOf(BookSearchRequestRejectedException.class);
		server.verify();
	}

	@Test
	void 설정_toString에_API_키가_노출되지_않는다() {
		Yes24Properties properties = new Yes24Properties(BASE_URL, "secret-value", Duration.ofSeconds(2),
				Duration.ofSeconds(3));

		assertThat(properties.toString()).doesNotContain("secret-value");
	}

}
