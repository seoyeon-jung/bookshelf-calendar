package com.bookshelf.calendar.auth;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.oauth2Login;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.cookie;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.bookshelf.calendar.TestcontainersConfiguration;
import com.bookshelf.calendar.domain.member.Member;
import com.bookshelf.calendar.domain.member.MemberRepository;
import jakarta.servlet.http.Cookie;
import java.util.List;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContext;
import org.springframework.security.core.context.SecurityContextImpl;
import org.springframework.security.oauth2.client.authentication.OAuth2AuthenticationToken;
import org.springframework.security.web.context.HttpSessionSecurityContextRepository;
import org.springframework.test.web.servlet.MockMvc;

/**
 * SPA용 쿠키 CSRF(XSRF-TOKEN 쿠키 → X-XSRF-TOKEN 헤더)와 POST /logout.
 *
 * spring-security-test의 csrf() 헬퍼는 쓰지 않는다. 이 헬퍼는 실제 CsrfFilter의 저장소를 리플렉션으로
 * HttpSessionCsrfTokenRepository 기반 테스트 저장소로 바꾸고 되돌리지 않아, 같은 컨텍스트의 다른 테스트까지 오염시킨다.
 * 또 헤더에 XOR 마스킹된 토큰을 넣어 spa() 핸들러(헤더는 원문 비교)와 맞지 않는다.
 * 그래서 브라우저와 같은 흐름(GET으로 쿠키 받기 → 같은 쿠키 + 헤더로 POST)으로 운영 설정 그대로 검증한다.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
class CsrfLogoutTest {

	private static final String CSRF_COOKIE = "XSRF-TOKEN";
	private static final String CSRF_HEADER = "X-XSRF-TOKEN";

	@Autowired
	MockMvc mockMvc;

	@Autowired
	MemberRepository memberRepository;

	@AfterEach
	void cleanUp() {
		memberRepository.deleteAllInBatch();
	}

	@Test
	void CSRF_토큰_없이_로그아웃하면_403_JSON() throws Exception {
		mockMvc.perform(post("/logout").session(loggedInSession(1L)))
			.andExpect(status().isForbidden())
			.andExpect(jsonPath("$.status").value(403))
			.andExpect(jsonPath("$.code").value("INVALID_CSRF_TOKEN"))
			.andExpect(jsonPath("$.message").exists());
	}

	@Test
	void 쿠키는_있지만_헤더_없이_로그아웃하면_403_JSON() throws Exception {
		MockHttpSession session = loggedInSession(memberId("csrf-nohdr"));
		Cookie xsrf = fetchCsrfCookie(session);

		mockMvc.perform(post("/logout").session(session).cookie(xsrf))
			.andExpect(status().isForbidden())
			.andExpect(jsonPath("$.status").value(403))
			.andExpect(jsonPath("$.code").value("INVALID_CSRF_TOKEN"));

		assertThat(session.isInvalid()).isFalse();
	}

	@Test
	void 쿠키와_다른_헤더_값으로_로그아웃하면_403_JSON() throws Exception {
		MockHttpSession session = loggedInSession(memberId("csrf-wrong"));
		Cookie xsrf = fetchCsrfCookie(session);

		mockMvc.perform(post("/logout").session(session).cookie(xsrf).header(CSRF_HEADER, xsrf.getValue() + "-wrong"))
			.andExpect(status().isForbidden())
			.andExpect(jsonPath("$.status").value(403))
			.andExpect(jsonPath("$.code").value("INVALID_CSRF_TOKEN"));

		assertThat(session.isInvalid()).isFalse();
	}

	@Test
	void 쿠키_값을_헤더로_보내면_로그아웃_204와_세션_무효화() throws Exception {
		MockHttpSession session = loggedInSession(memberId("csrf-ok"));
		Cookie xsrf = fetchCsrfCookie(session);

		mockMvc.perform(post("/logout").session(session).cookie(xsrf).header(CSRF_HEADER, xsrf.getValue()))
			.andExpect(status().isNoContent())
			.andExpect(cookie().maxAge("JSESSIONID", 0));

		assertThat(session.isInvalid()).isTrue();
	}

	@Test
	void 로그인_상태라도_CSRF_토큰_없는_API_상태변경_요청은_403() throws Exception {
		Member member = memberRepository.save(Member.create("독자", "KAKAO", "csrf-1"));

		mockMvc.perform(post("/api/me").with(oauth2Login().oauth2User(new LoginMember(member.getId()))))
			.andExpect(status().isForbidden())
			.andExpect(jsonPath("$.code").value("INVALID_CSRF_TOKEN"));
	}

	@Test
	void GET_응답에_JS가_읽을_수_있는_XSRF_TOKEN_쿠키가_발급된다() throws Exception {
		Member member = memberRepository.save(Member.create("독자", "KAKAO", "csrf-2"));

		mockMvc.perform(get("/api/me").with(oauth2Login().oauth2User(new LoginMember(member.getId()))))
			.andExpect(status().isOk())
			.andExpect(cookie().exists(CSRF_COOKIE))
			.andExpect(cookie().httpOnly(CSRF_COOKIE, false));
	}

	/** 브라우저처럼 GET 요청으로 XSRF-TOKEN 쿠키를 받는다 */
	private Cookie fetchCsrfCookie(MockHttpSession session) throws Exception {
		Cookie xsrf = mockMvc.perform(get("/api/me").session(session))
			.andExpect(status().isOk())
			.andExpect(cookie().httpOnly(CSRF_COOKIE, false))
			.andReturn().getResponse().getCookie(CSRF_COOKIE);
		assertThat(xsrf).isNotNull();
		assertThat(xsrf.getValue()).isNotBlank();
		return xsrf;
	}

	private Long memberId(String oauthId) {
		return memberRepository.save(Member.create("독자", "KAKAO", oauthId)).getId();
	}

	private static MockHttpSession loggedInSession(Long memberId) {
		LoginMember principal = new LoginMember(memberId);
		SecurityContext context = new SecurityContextImpl(
			new OAuth2AuthenticationToken(principal, List.of(new SimpleGrantedAuthority("ROLE_USER")), "kakao"));
		MockHttpSession session = new MockHttpSession();
		session.setAttribute(HttpSessionSecurityContextRepository.SPRING_SECURITY_CONTEXT_KEY, context);
		return session;
	}

}
