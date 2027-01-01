package com.bookshelf.calendar.auth.app;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.startsWith;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.BDDMockito.given;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.options;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.cookie;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.redirectedUrl;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.bookshelf.calendar.TestcontainersConfiguration;
import com.bookshelf.calendar.auth.KakaoOAuth2UserService;
import com.bookshelf.calendar.auth.LoginMember;
import com.bookshelf.calendar.domain.member.Member;
import com.bookshelf.calendar.domain.member.MemberRepository;
import com.bookshelf.calendar.external.kakao.KakaoUnlinkClient;
import java.time.LocalDateTime;
import java.util.List;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContext;
import org.springframework.security.core.context.SecurityContextImpl;
import org.springframework.security.oauth2.client.authentication.OAuth2AuthenticationToken;
import org.springframework.security.oauth2.client.endpoint.OAuth2AccessTokenResponseClient;
import org.springframework.security.oauth2.client.endpoint.OAuth2AuthorizationCodeGrantRequest;
import org.springframework.security.oauth2.core.OAuth2AccessToken;
import org.springframework.security.oauth2.core.endpoint.OAuth2AccessTokenResponse;
import org.springframework.security.web.context.HttpSessionSecurityContextRepository;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.web.util.UriComponentsBuilder;

/**
 * 앱 로그인 (#174): 카카오 로그인 → 일회용 코드 → 토큰 → API. 카카오 호출은 모두 가짜로 바꾼다.
 * 웹 로그인이 그대로인지(세션, CSRF, 돌아가는 주소)도 같은 필터로 확인한다.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import({ TestcontainersConfiguration.class, AppLoginApiTest.FakeKakao.class })
class AppLoginApiTest {

	@TestConfiguration(proxyBeanMethods = false)
	static class FakeKakao {

		@Bean
		OAuth2AccessTokenResponseClient<OAuth2AuthorizationCodeGrantRequest> fakeTokenClient() {
			return request -> OAuth2AccessTokenResponse.withToken("kakao-token")
				.tokenType(OAuth2AccessToken.TokenType.BEARER).expiresIn(60).build();
		}

	}

	private static final String VERIFIER = "test-verifier-0123456789-0123456789-0123456789";
	private static final String APP_ORIGIN = "https://localhost";

	@Autowired
	MockMvc mockMvc;

	@Autowired
	MemberRepository memberRepository;

	@Autowired
	AppTokenService appTokenService;

	@Autowired
	JdbcTemplate jdbcTemplate;

	@Value("${app.frontend-url}")
	String frontendUrl;

	@MockitoBean
	KakaoOAuth2UserService kakaoOAuth2UserService;

	@MockitoBean
	KakaoUnlinkClient kakaoUnlinkClient;

	private Long me;

	@BeforeEach
	void setUp() {
		me = member("app-me");
		given(kakaoOAuth2UserService.loadUser(any())).willReturn(new LoginMember(me));
	}

	@AfterEach
	void cleanUp() {
		List.of("app_token", "reading_log", "reading_cycle", "user_book", "book")
			.forEach(table -> jdbcTemplate.update("DELETE FROM " + table));
		memberRepository.deleteAllInBatch();
	}

	// --- 로그인 ---

	@Test
	void 카카오_로그인_뒤_코드를_토큰으로_바꿔_내_정보를_본다() throws Exception {
		MockHttpSession browser = new MockHttpSession();

		String code = appLogin(browser);
		String token = exchangeForToken(code);

		mockMvc.perform(bearer(get("/api/me"), token)).andExpect(status().isOk());
		// 브라우저에는 로그인이 남지 않는다
		assertThat(browser.isInvalid()).isTrue();
		// DB에는 원문이 없다
		assertThat(jdbcTemplate.queryForList("SELECT token_hash FROM app_token", String.class))
			.containsExactly(AppSecrets.sha256Hex(token)).doesNotContain(token);
	}

	@Test
	void 코드는_다시_쓸_수_없고_틀린_verifier도_거부한다() throws Exception {
		String used = appLogin(new MockHttpSession());
		exchangeForToken(used);
		exchange(used, VERIFIER).andExpect(status().isBadRequest())
			.andExpect(jsonPath("$.code").value("INVALID_APP_LOGIN"));

		String stolen = appLogin(new MockHttpSession());
		exchange(stolen, "attacker").andExpect(status().isBadRequest())
			.andExpect(jsonPath("$.code").value("INVALID_APP_LOGIN"));
		exchange(stolen, VERIFIER).andExpect(status().isBadRequest());
		exchange("", "").andExpect(status().isBadRequest());
	}

	@Test
	void 로그인을_취소하면_앱으로_돌아간다() throws Exception {
		MockHttpSession browser = new MockHttpSession();
		String state = start(browser, AppSecrets.challengeOf(VERIFIER));

		mockMvc.perform(get("/login/oauth2/code/kakao").session(browser)
				.param("error", "access_denied").param("state", state))
			.andExpect(redirectedUrl(frontendUrl + "/app/login?error=login"));
	}

	@Test
	void 형식이_틀린_challenge로는_로그인을_시작하지_않는다() throws Exception {
		mockMvc.perform(get("/oauth2/authorization/kakao").param("app_challenge", "https://evil.example"))
			.andExpect(status().isUnauthorized());
	}

	// --- 웹은 그대로 ---

	@Test
	void 웹_로그인은_세션에_저장되고_첫_화면으로_간다() throws Exception {
		MockHttpSession browser = new MockHttpSession();

		callback(browser, start(browser, null)).andExpect(redirectedUrl(frontendUrl));

		mockMvc.perform(get("/api/me").session(browser)).andExpect(status().isOk());
	}

	@Test
	void 웹_로그인을_취소하면_웹_첫_화면으로_간다() throws Exception {
		MockHttpSession browser = new MockHttpSession();
		String state = start(browser, null);

		mockMvc.perform(get("/login/oauth2/code/kakao").session(browser)
				.param("error", "access_denied").param("state", state))
			.andExpect(redirectedUrl(frontendUrl + "/?login=error"));
	}

	@Test
	void 앱_로그인을_해도_브라우저의_웹_로그인은_바뀌지_않는다() throws Exception {
		Long webMember = member("app-web");
		MockHttpSession browser = webSession(webMember);

		appLogin(browser);

		assertThat(browser.isInvalid()).isFalse();
		SecurityContext context = (SecurityContext) browser
			.getAttribute(HttpSessionSecurityContextRepository.SPRING_SECURITY_CONTEXT_KEY);
		assertThat(((LoginMember) context.getAuthentication().getPrincipal()).memberId()).isEqualTo(webMember);
	}

	@Test
	void 앱_로그인을_그만두고_웹으로_로그인하면_웹으로_간다() throws Exception {
		MockHttpSession browser = new MockHttpSession();
		start(browser, AppSecrets.challengeOf(VERIFIER));

		callback(browser, start(browser, null)).andExpect(redirectedUrl(frontendUrl));
	}

	// --- 토큰 ---

	@Test
	void 만료된_토큰과_없는_토큰은_401() throws Exception {
		String token = appTokenService.issue(me);
		jdbcTemplate.update("UPDATE app_token SET expires_at = ?", LocalDateTime.now().minusDays(2));

		mockMvc.perform(bearer(get("/api/me"), token)).andExpect(status().isUnauthorized())
			.andExpect(jsonPath("$.code").value("UNAUTHORIZED"));
		mockMvc.perform(bearer(get("/api/me"), "unknown")).andExpect(status().isUnauthorized());
	}

	@Test
	void 쓰면_만료가_90일_뒤로_늘어난다() throws Exception {
		String token = appTokenService.issue(me);
		jdbcTemplate.update("UPDATE app_token SET expires_at = ?", LocalDateTime.now().plusDays(3));

		mockMvc.perform(bearer(get("/api/me"), token)).andExpect(status().isOk());

		assertThat(jdbcTemplate.queryForObject("SELECT expires_at FROM app_token", LocalDateTime.class))
			.isAfter(LocalDateTime.now().plusDays(88));
	}

	@Test
	void 토큰_요청은_CSRF_없이_바꿀_수_있다() throws Exception {
		mockMvc.perform(rename(bearer(patch("/api/me"), appTokenService.issue(me)), "앱닉네임")).andExpect(status().isOk());

		assertThat(nickname(me)).isEqualTo("앱닉네임");
	}

	@Test
	void 쿠키와_토큰이_함께_오면_토큰만_본다() throws Exception {
		Long cookieMember = member("app-cookie");
		String token = appTokenService.issue(me);

		mockMvc.perform(rename(bearer(patch("/api/me"), token).session(webSession(cookieMember)), "토큰주인"))
			.andExpect(status().isOk());
		assertThat(nickname(me)).isEqualTo("토큰주인");
		assertThat(nickname(cookieMember)).isEqualTo("독자");

		// 토큰이 틀리면 쿠키로 대신 로그인하지 않는다
		mockMvc.perform(rename(bearer(patch("/api/me"), "wrong").session(webSession(cookieMember)), "몰래"))
			.andExpect(status().isUnauthorized());
		assertThat(nickname(cookieMember)).isEqualTo("독자");
	}

	@Test
	void 쿠키만_있는_요청은_CSRF_검사를_그대로_받는다() throws Exception {
		mockMvc.perform(rename(patch("/api/me").session(webSession(me)), "몰래")).andExpect(status().isForbidden())
			.andExpect(jsonPath("$.code").value("INVALID_CSRF_TOKEN"));
		mockMvc.perform(rename(patch("/api/me").session(webSession(me)).header("Authorization", "Basic abc"), "몰래"))
			.andExpect(status().isForbidden());
	}

	@Test
	void 다른_사람의_책은_토큰으로도_404() throws Exception {
		Long other = member("app-other");
		jdbcTemplate.update("INSERT INTO book (source, isbn13, yes24_item_id, created_at) VALUES ('YES24', '9781740000001', 174000001, NOW())");
		jdbcTemplate.update("INSERT INTO user_book (user_id, book_id, status, created_at) SELECT ?, id, 'WISH', NOW() FROM book", other);
		Long userBookId = jdbcTemplate.queryForObject("SELECT id FROM user_book", Long.class);

		mockMvc.perform(bearer(delete("/api/me/books/" + userBookId), appTokenService.issue(me)))
			.andExpect(status().isNotFound());

		assertThat(jdbcTemplate.queryForObject("SELECT COUNT(*) FROM user_book", Integer.class)).isEqualTo(1);
	}

	@Test
	void 로그아웃하면_그_기기의_토큰만_401() throws Exception {
		String phone = appTokenService.issue(me);
		String tablet = appTokenService.issue(me);

		mockMvc.perform(bearer(post("/api/app/logout"), phone)).andExpect(status().isNoContent());

		mockMvc.perform(bearer(get("/api/me"), phone)).andExpect(status().isUnauthorized());
		mockMvc.perform(bearer(get("/api/me"), tablet)).andExpect(status().isOk());
	}

	@Test
	void 탈퇴하면_모든_기기의_토큰이_401() throws Exception {
		given(kakaoUnlinkClient.unlink("app-me")).willReturn(true);
		String phone = appTokenService.issue(me);
		String tablet = appTokenService.issue(me);

		mockMvc.perform(bearer(delete("/api/me"), phone)).andExpect(status().isOk());

		assertThat(memberRepository.existsById(me)).isFalse();
		mockMvc.perform(bearer(get("/api/me"), phone)).andExpect(status().isUnauthorized());
		mockMvc.perform(bearer(get("/api/me/books"), tablet)).andExpect(status().isUnauthorized());
	}

	// --- CORS ---

	@Test
	void 앱의_origin만_CORS를_허용하고_쿠키는_허용하지_않는다() throws Exception {
		mockMvc.perform(preflight(APP_ORIGIN)).andExpect(status().isOk())
			.andExpect(header().string("Access-Control-Allow-Origin", APP_ORIGIN))
			.andExpect(header().doesNotExist("Access-Control-Allow-Credentials"));
		for (String origin : List.of("https://evil.example", "http://localhost:3000", "https://localhost.evil.example", "null")) {
			mockMvc.perform(preflight(origin)).andExpect(status().isForbidden())
				.andExpect(header().doesNotExist("Access-Control-Allow-Origin"));
		}
		// 401도 앱이 읽을 수 있어야 로그인 화면으로 보낼 수 있다
		mockMvc.perform(bearer(get("/api/me"), "unknown").header("Origin", APP_ORIGIN))
			.andExpect(status().isUnauthorized())
			.andExpect(header().string("Access-Control-Allow-Origin", APP_ORIGIN));
	}

	// --- 도우미 ---

	/** 카카오 로그인 화면으로 보내고 state를 돌려준다. challenge가 null이면 웹 로그인 */
	private String start(MockHttpSession browser, String challenge) throws Exception {
		MockHttpServletRequestBuilder request = get("/oauth2/authorization/kakao").session(browser);
		if (challenge != null) {
			request.param("app_challenge", challenge);
		}
		String location = mockMvc.perform(request).andExpect(status().is3xxRedirection())
			.andExpect(header().string("Location", startsWith("https://kauth.kakao.com/")))
			.andReturn().getResponse().getRedirectedUrl();
		// challenge는 우리 서버에만 두고 카카오로 보내지 않는다
		assertThat(location).doesNotContain("app_challenge");
		return java.net.URLDecoder.decode(
				UriComponentsBuilder.fromUriString(location).build().getQueryParams().getFirst("state"),
				java.nio.charset.StandardCharsets.UTF_8);
	}

	private ResultActions callback(MockHttpSession browser, String state) throws Exception {
		return mockMvc.perform(get("/login/oauth2/code/kakao").session(browser).param("code", "kakao-code")
			.param("state", state));
	}

	private String appLogin(MockHttpSession browser) throws Exception {
		String location = callback(browser, start(browser, AppSecrets.challengeOf(VERIFIER)))
			.andReturn().getResponse().getRedirectedUrl();
		assertThat(location).startsWith(frontendUrl + "/app/login?code=");
		return location.substring(location.indexOf("code=") + 5);
	}

	private ResultActions exchange(String code, String verifier) throws Exception {
		return mockMvc.perform(post("/api/app/token").header("Origin", APP_ORIGIN)
			.contentType(MediaType.APPLICATION_JSON)
			.content("{\"code\":\"" + code + "\",\"verifier\":\"" + verifier + "\"}"));
	}

	private String exchangeForToken(String code) throws Exception {
		String body = exchange(code, VERIFIER).andExpect(status().isOk())
			.andExpect(header().string("Cache-Control", org.hamcrest.Matchers.containsString("no-store")))
			.andExpect(cookie().doesNotExist("JSESSIONID"))
			.andReturn().getResponse().getContentAsString();
		return com.jayway.jsonpath.JsonPath.read(body, "$.token");
	}

	private static MockHttpServletRequestBuilder bearer(MockHttpServletRequestBuilder request, String token) {
		return request.header("Authorization", "Bearer " + token);
	}

	private static MockHttpServletRequestBuilder rename(MockHttpServletRequestBuilder request, String nickname) {
		return request.contentType(MediaType.APPLICATION_JSON).content("{\"nickname\":\"" + nickname + "\"}");
	}

	private static MockHttpServletRequestBuilder preflight(String origin) {
		return options("/api/me").header("Origin", origin).header("Access-Control-Request-Method", "PATCH")
			.header("Access-Control-Request-Headers", "authorization,content-type");
	}

	private static MockHttpSession webSession(Long memberId) {
		MockHttpSession session = new MockHttpSession();
		session.setAttribute(HttpSessionSecurityContextRepository.SPRING_SECURITY_CONTEXT_KEY,
				new SecurityContextImpl(new OAuth2AuthenticationToken(new LoginMember(memberId),
						List.of(new SimpleGrantedAuthority("ROLE_USER")), "kakao")));
		return session;
	}

	private Long member(String oauthId) {
		return memberRepository.save(Member.create("독자", "KAKAO", oauthId)).getId();
	}

	private String nickname(Long memberId) {
		return memberRepository.findById(memberId).orElseThrow().getNickname();
	}

}
