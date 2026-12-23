package com.bookshelf.calendar.external.kakao;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.content;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.header;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.method;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withException;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withStatus;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;

import java.io.IOException;
import java.time.Duration;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestClient;

/** 카카오 연결 끊기 요청 모양과 실패 처리 (#124). 실제 카카오는 호출하지 않는다 */
class KakaoUnlinkClientTest {

	private static final String URL = "https://kapi.kakao.test/v1/user/unlink";

	private MockRestServiceServer server;

	private KakaoUnlinkClient client(String adminKey) {
		RestClient.Builder builder = RestClient.builder();
		server = MockRestServiceServer.bindTo(builder).build();
		return new KakaoUnlinkClient(builder, properties(adminKey));
	}

	private static KakaoProperties properties(String adminKey) {
		return new KakaoProperties("https://kapi.kakao.test", adminKey, Duration.ofSeconds(1), Duration.ofSeconds(1));
	}

	@Test
	void 어드민_키와_회원번호를_폼으로_보내고_성공이면_true() {
		KakaoUnlinkClient client = client("test-key");
		server.expect(requestTo(URL))
			.andExpect(method(HttpMethod.POST))
			.andExpect(header("Authorization", "KakaoAK test-key"))
			.andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_FORM_URLENCODED))
			.andExpect(content().formDataContains(Map.of("target_id_type", "user_id", "target_id", "12345")))
			.andRespond(withSuccess("{\"id\":12345}", MediaType.APPLICATION_JSON));

		assertThat(client.unlink("12345")).isTrue();
		server.verify();
	}

	@Test
	void 카카오가_거절하거나_장애면_예외_대신_false() {
		for (HttpStatus status : new HttpStatus[] { HttpStatus.BAD_REQUEST, HttpStatus.UNAUTHORIZED,
				HttpStatus.INTERNAL_SERVER_ERROR }) {
			KakaoUnlinkClient client = client("test-key");
			server.expect(requestTo(URL)).andRespond(withStatus(status));

			assertThat(client.unlink("12345")).as("%s", status).isFalse();
		}
	}

	@Test
	void 연결_실패도_false() {
		KakaoUnlinkClient client = client("test-key");
		server.expect(requestTo(URL)).andRespond(withException(new IOException("연결 실패")));

		assertThat(client.unlink("12345")).isFalse();
	}

	@Test
	void 키가_없으면_호출하지_않고_false() {
		KakaoUnlinkClient client = client("");

		assertThat(client.unlink("12345")).isFalse();
		server.verify();
	}

	@Test
	void 설정을_출력해도_키가_보이지_않는다() {
		assertThat(properties("secret-key").toString()).doesNotContain("secret-key");
	}

}
