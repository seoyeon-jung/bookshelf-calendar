package com.bookshelf.calendar.api.me;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.oauth2Login;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.bookshelf.calendar.TestcontainersConfiguration;
import com.bookshelf.calendar.auth.LoginMember;
import com.bookshelf.calendar.domain.member.Member;
import com.bookshelf.calendar.domain.member.MemberRepository;
import com.bookshelf.calendar.domain.member.MemberService;
import jakarta.servlet.http.Cookie;
import java.nio.charset.StandardCharsets;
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
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.RequestPostProcessor;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.json.JsonMapper;

@SpringBootTest
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
class MeApiTest {

	@Autowired
	MockMvc mockMvc;

	@Autowired
	MemberRepository memberRepository;

	@Autowired
	MemberService memberService;

	@Autowired
	JsonMapper jsonMapper;

	@AfterEach
	void cleanUp() {
		memberRepository.deleteAllInBatch();
	}

	@Test
	void 세션_없이_요청하면_리다이렉트가_아니라_401_JSON() throws Exception {
		mockMvc.perform(get("/api/me"))
			.andExpect(status().isUnauthorized())
			.andExpect(header().doesNotExist("Location"))
			.andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_JSON))
			.andExpect(jsonPath("$.status").value(401))
			.andExpect(jsonPath("$.code").value("UNAUTHORIZED"))
			.andExpect(jsonPath("$.message").value("로그인이 필요합니다."));
	}

	@Test
	void 로그인_사용자는_DTO_필드만_받는다() throws Exception {
		Member member = memberRepository.save(Member.create("독자", "KAKAO", "me-1"));

		MvcResult result = mockMvc.perform(get("/api/me").with(oauth2Login().oauth2User(new LoginMember(member.getId()))))
			.andExpect(status().isOk())
			.andExpect(jsonPath("$.id").value(member.getId()))
			.andExpect(jsonPath("$.nickname").value("독자"))
			.andExpect(jsonPath("$.shelfVisibility").value("PRIVATE"))
			.andExpect(jsonPath("$.joinedAt").value(member.getCreatedAt().toLocalDate().toString()))
			.andExpect(jsonPath("$.oauthId").doesNotExist())
			.andExpect(jsonPath("$.oauthProvider").doesNotExist())
			.andExpect(jsonPath("$.createdAt").doesNotExist())
			.andReturn();

		Map<String, Object> body = jsonMapper.readValue(
			result.getResponse().getContentAsString(StandardCharsets.UTF_8), new TypeReference<>() {
			});
		assertThat(body).containsOnlyKeys("id", "nickname", "shelfVisibility", "joinedAt", "shelfTheme", "avatar");
	}

	@Test
	void 요청의_userId_파라미터는_무시하고_로그인_사용자_기준으로_응답한다() throws Exception {
		Member me = memberRepository.save(Member.create("나", "KAKAO", "me-2"));
		Member other = memberRepository.save(Member.create("남", "KAKAO", "other-2"));

		mockMvc.perform(get("/api/me").param("userId", String.valueOf(other.getId()))
				.with(oauth2Login().oauth2User(new LoginMember(me.getId()))))
			.andExpect(status().isOk())
			.andExpect(jsonPath("$.id").value(me.getId()))
			.andExpect(jsonPath("$.nickname").value("나"));
	}

	@Test
	void 세션은_있지만_Member가_없으면_401_JSON() throws Exception {
		mockMvc.perform(get("/api/me").with(oauth2Login().oauth2User(new LoginMember(Long.MAX_VALUE))))
			.andExpect(status().isUnauthorized())
			.andExpect(jsonPath("$.status").value(401))
			.andExpect(jsonPath("$.code").value("UNAUTHORIZED"))
			.andExpect(jsonPath("$.message").value("로그인이 필요합니다."));
	}

	// --- 닉네임 변경 (#111) ---

	@Test
	void 닉네임을_바꾸면_앞뒤_공백을_빼고_저장하고_바뀐_정보를_돌려준다() throws Exception {
		Member me = memberRepository.save(Member.create("카카오이름", "KAKAO", "nick-1"));

		changeNickname(me.getId(), "  책벌레  ").andExpect(status().isOk())
			.andExpect(jsonPath("$.id").value(me.getId()))
			.andExpect(jsonPath("$.nickname").value("책벌레"));

		assertThat(nicknameOf(me)).isEqualTo("책벌레");
	}

	@Test
	void 남의_id를_함께_보내도_내_닉네임만_바뀐다() throws Exception {
		Member me = memberRepository.save(Member.create("나", "KAKAO", "nick-2"));
		Member other = memberRepository.save(Member.create("남", "KAKAO", "nick-3"));

		mockMvc.perform(patch("/api/me").param("userId", String.valueOf(other.getId()))
				.with(oauth2Login().oauth2User(new LoginMember(me.getId())))
				.with(csrfCookie())
				.contentType(MediaType.APPLICATION_JSON)
				.content(jsonMapper.writeValueAsString(
						Map.of("nickname", "새이름", "id", other.getId(), "userId", other.getId()))))
			.andExpect(status().isOk())
			.andExpect(jsonPath("$.id").value(me.getId()));

		assertThat(nicknameOf(me)).isEqualTo("새이름");
		assertThat(nicknameOf(other)).isEqualTo("남");
	}

	@Test
	void 다른_사람과_같은_닉네임도_쓸_수_있다() throws Exception {
		memberRepository.save(Member.create("책벌레", "KAKAO", "nick-4"));
		Member me = memberRepository.save(Member.create("나", "KAKAO", "nick-5"));

		changeNickname(me.getId(), "책벌레").andExpect(status().isOk());
	}

	@Test
	void 글자_수는_이모지도_한_글자로_센다() throws Exception {
		Member me = memberRepository.save(Member.create("나", "KAKAO", "nick-6"));
		String twenty = "📚".repeat(20);

		changeNickname(me.getId(), twenty).andExpect(status().isOk());
		assertThat(nicknameOf(me)).isEqualTo(twenty);
		changeNickname(me.getId(), "📚".repeat(21)).andExpect(status().isBadRequest());
		assertThat(nicknameOf(me)).isEqualTo(twenty);
	}

	/** 빈 값, 공백만, 전각 공백만, 보이지 않는 글자만, 21자, 줄바꿈 */
	@ParameterizedTest
	@ValueSource(strings = { "", "   ", "\u3000", "\u200B\u200D", "가나다라마바사아자차카타파하가나다라마바사", "책\n벌레" })
	void 쓸_수_없는_닉네임은_400이고_그대로다(String nickname) throws Exception {
		Member me = memberRepository.save(Member.create("나", "KAKAO", "nick-7"));

		changeNickname(me.getId(), nickname).andExpect(status().isBadRequest())
			.andExpect(jsonPath("$.code").value("INVALID_REQUEST"));

		assertThat(nicknameOf(me)).isEqualTo("나");
	}

	@Test
	void 닉네임을_보내지_않으면_400() throws Exception {
		Member me = memberRepository.save(Member.create("나", "KAKAO", "nick-8"));

		mockMvc.perform(patch("/api/me").with(oauth2Login().oauth2User(new LoginMember(me.getId())))
				.with(csrfCookie())
				.contentType(MediaType.APPLICATION_JSON)
				.content("{}"))
			.andExpect(status().isBadRequest());
	}

	@Test
	void 바꾼_닉네임은_다시_로그인해도_카카오_이름으로_돌아가지_않는다() throws Exception {
		Long id = memberService.findOrCreate("KAKAO", "nick-9", "카카오이름");
		changeNickname(id, "책벌레").andExpect(status().isOk());

		assertThat(memberService.findOrCreate("KAKAO", "nick-9", "카카오이름")).isEqualTo(id);

		assertThat(memberRepository.findById(id).orElseThrow().getNickname()).isEqualTo("책벌레");
	}

	@Test
	void 로그인하지_않고_닉네임을_바꾸면_401() throws Exception {
		mockMvc.perform(patch("/api/me").with(csrfCookie())
				.contentType(MediaType.APPLICATION_JSON)
				.content("{\"nickname\":\"책벌레\"}"))
			.andExpect(status().isUnauthorized())
			.andExpect(jsonPath("$.code").value("UNAUTHORIZED"));
	}

	@Test
	void CSRF_토큰_없이_닉네임을_바꾸면_403이고_그대로다() throws Exception {
		Member me = memberRepository.save(Member.create("나", "KAKAO", "nick-10"));

		mockMvc.perform(patch("/api/me").with(oauth2Login().oauth2User(new LoginMember(me.getId())))
				.contentType(MediaType.APPLICATION_JSON)
				.content("{\"nickname\":\"책벌레\"}"))
			.andExpect(status().isForbidden())
			.andExpect(jsonPath("$.code").value("INVALID_CSRF_TOKEN"));

		assertThat(nicknameOf(me)).isEqualTo("나");
	}

	@Test
	void 세션은_있지만_Member가_없으면_닉네임_변경도_401() throws Exception {
		changeNickname(Long.MAX_VALUE, "책벌레").andExpect(status().isUnauthorized())
			.andExpect(jsonPath("$.code").value("UNAUTHORIZED"));
	}

	private ResultActions changeNickname(Long memberId, String nickname) throws Exception {
		return mockMvc.perform(patch("/api/me").with(oauth2Login().oauth2User(new LoginMember(memberId)))
			.with(csrfCookie())
			.contentType(MediaType.APPLICATION_JSON)
			.content(jsonMapper.writeValueAsString(Map.of("nickname", nickname))));
	}

	/**
	 * 브라우저처럼 GET으로 받은 XSRF-TOKEN 쿠키 값을 헤더로 보낸다. csrf() 헬퍼는 공유 컨텍스트의 CsrfFilter 저장소를
	 * 바꾸고 되돌리지 않아 다른 테스트(CsrfLogoutTest)를 깨뜨리므로 쓰지 않는다
	 */
	private RequestPostProcessor csrfCookie() throws Exception {
		Cookie xsrf = mockMvc.perform(get("/api/me")).andReturn().getResponse().getCookie("XSRF-TOKEN");
		assertThat(xsrf).isNotNull();
		return request -> {
			request.setCookies(xsrf);
			request.addHeader("X-XSRF-TOKEN", xsrf.getValue());
			return request;
		};
	}

	private String nicknameOf(Member member) {
		return memberRepository.findById(member.getId()).orElseThrow().getNickname();
	}

}
