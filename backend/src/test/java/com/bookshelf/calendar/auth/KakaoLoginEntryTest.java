package com.bookshelf.calendar.auth;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.bookshelf.calendar.TestcontainersConfiguration;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.web.util.UriComponents;
import org.springframework.web.util.UriComponentsBuilder;

/**
 * application.yml의 카카오 registration/provider 설정이 oauth2Login에 연결됐는지 확인한다.
 * 카카오로 실제 요청을 보내지 않고, 우리 서버가 만든 리다이렉트 URL만 검사한다.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
class KakaoLoginEntryTest {

	@Autowired
	MockMvc mockMvc;

	@Test
	void 카카오_로그인_진입은_카카오_인가_URL로_리다이렉트된다() throws Exception {
		String location = mockMvc.perform(get("/oauth2/authorization/kakao"))
			.andExpect(status().is3xxRedirection())
			.andReturn().getResponse().getRedirectedUrl();

		UriComponents uri = UriComponentsBuilder.fromUriString(location).build();
		assertThat(uri.getScheme() + "://" + uri.getHost() + uri.getPath())
			.isEqualTo("https://kauth.kakao.com/oauth/authorize");
		assertThat(uri.getQueryParams().getFirst("response_type")).isEqualTo("code");
		assertThat(uri.getQueryParams().getFirst("scope")).isEqualTo("profile_nickname");
		assertThat(uri.getQueryParams().getFirst("redirect_uri"))
			.isEqualTo("http://localhost/login/oauth2/code/kakao");
	}

}
