package com.bookshelf.calendar.api.book;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.BDDMockito.given;
import static org.mockito.Mockito.verifyNoInteractions;

import com.bookshelf.calendar.TestcontainersConfiguration;
import com.bookshelf.calendar.external.booksearch.BookSearchClient;
import com.bookshelf.calendar.external.booksearch.BookSearchResult;
import java.io.IOException;
import java.net.CookieManager;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.SpringBootTest.WebEnvironment;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Import;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoBean;

/**
 * 실제 Tomcat을 거치는 쿼리 파라미터 디코딩. MockMvc는 Tomcat 파라미터 디코딩을 거치지 않아 이 경우를 잡지 못한다.
 * <p>
 * UTF-8이 아닌 바이트(예: CP949로 보낸 "데미안" = %B5%A5%B9%CC%BE%C8)는 Tomcat이 파라미터를 읽을 때
 * InvalidParameterException을 던진다. 이는 클라이언트 잘못이므로 500이 아니라 400 INVALID_REQUEST여야 한다.
 * <p>
 * 파라미터는 인증을 통과한 뒤 읽히므로 로그인 세션이 필요하다: local 프로필의 /dev/login으로 세션을 만든다
 * (보안 설정 변경 없음). URI를 다시 인코딩하지 않도록 java.net.http.HttpClient + URI.create를 쓴다.
 * 랜덤 포트만 쓰고, 외부 API는 목(BookSearchClient)으로 바꿔 실제 YES24를 호출하지 않는다.
 */
@SpringBootTest(webEnvironment = WebEnvironment.RANDOM_PORT)
@ActiveProfiles("local")
@Import(TestcontainersConfiguration.class)
class BookSearchEncodingTest {

	@LocalServerPort
	int port;

	@MockitoBean
	BookSearchClient bookSearchClient;

	private HttpClient http;

	@BeforeEach
	void loginWithDevSession() throws Exception {
		// 쿠키(JSESSIONID)를 기억하고, /dev/login의 프론트 리다이렉트는 따라가지 않는다
		http = HttpClient.newBuilder()
			.cookieHandler(new CookieManager())
			.followRedirects(HttpClient.Redirect.NEVER)
			.build();
		HttpResponse<Void> login = http.send(HttpRequest.newBuilder(uri("/dev/login")).GET().build(),
				HttpResponse.BodyHandlers.discarding());
		assertThat(login.statusCode()).isEqualTo(302);
	}

	private URI uri(String pathAndQuery) {
		return URI.create("http://localhost:" + port + pathAndQuery);
	}

	private HttpResponse<String> get(String pathAndQuery) throws IOException, InterruptedException {
		return http.send(HttpRequest.newBuilder(uri(pathAndQuery)).GET().build(),
				HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
	}

	@Test
	void UTF8로_인코딩한_한글_검색어는_실제_Tomcat에서도_정상_처리된다() throws Exception {
		given(bookSearchClient.search("데미안", 1, 20)).willReturn(BookSearchResult.empty(1, 20));

		HttpResponse<String> response = get("/api/books/search?query=%EB%8D%B0%EB%AF%B8%EC%95%88");

		assertThat(response.statusCode()).isEqualTo(200);
		assertThat(response.body()).contains("\"items\":[]");
	}

	@Test
	void UTF8이_아닌_바이트로_인코딩한_검색어는_400_INVALID_REQUEST이고_내부_정보가_없다() throws Exception {
		// CP949 "데미안"
		HttpResponse<String> response = get("/api/books/search?query=%B5%A5%B9%CC%BE%C8");

		assertThat(response.statusCode()).isEqualTo(400);
		assertThat(response.headers().firstValue("Content-Type")).hasValueSatisfying(
				contentType -> assertThat(contentType).startsWith("application/json"));
		assertThat(response.body()).contains("\"status\":400", "\"code\":\"INVALID_REQUEST\"",
				"\"message\":\"요청 값이 올바르지 않습니다.\"");
		assertThat(response.body()).doesNotContain("Exception", "Character decoding", "query", "tomcat", "trace");
		verifyNoInteractions(bookSearchClient);
	}

}
