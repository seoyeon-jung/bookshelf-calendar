package com.bookshelf.calendar.api.me;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.oauth2Login;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.bookshelf.calendar.TestcontainersConfiguration;
import com.bookshelf.calendar.auth.LoginMember;
import com.bookshelf.calendar.domain.member.Avatar;
import com.bookshelf.calendar.domain.member.Member;
import com.bookshelf.calendar.domain.member.MemberRepository;
import com.bookshelf.calendar.domain.member.MemberService;
import com.bookshelf.calendar.domain.member.ShelfTheme;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.EnumSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

/** 서재 디자인·프로필 캐릭터 고르기 (#146). csrf() 헬퍼를 쓰지 않는 이유는 CsrfLogoutTest 참고 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
class MeAppearanceApiTest {

	private static final String THEME = "/api/me/shelf-theme";
	private static final String AVATAR = "/api/me/avatar";

	@Autowired
	MockMvc mockMvc;

	@Autowired
	MemberRepository memberRepository;

	@Autowired
	MemberService memberService;

	@Autowired
	JdbcTemplate jdbcTemplate;

	@AfterEach
	void cleanUp() {
		memberRepository.deleteAllInBatch();
	}

	@Test
	void 고르지_않으면_책가도와_달마다_띠_동물이다() throws Exception {
		Long me = member("look-1");

		mockMvc.perform(get("/api/me").with(oauth2Login().oauth2User(new LoginMember(me))))
			.andExpect(status().isOk())
			.andExpect(jsonPath("$.shelfTheme").value("CHAEKGADO"))
			.andExpect(jsonPath("$.avatar").isEmpty());
	}

	@Test
	void 두_칸이_생기기_전에_가입한_회원도_기본값을_받는다() {
		// 새 칸을 적지 않은 INSERT = DB 기본값
		jdbcTemplate.update("INSERT INTO users (nickname, oauth_provider, oauth_id, created_at) VALUES ('독자', 'KAKAO', 'look-2', NOW())");

		Member member = memberRepository.findByOauthProviderAndOauthId("KAKAO", "look-2").orElseThrow();
		assertThat(member.getShelfTheme()).isEqualTo(ShelfTheme.CHAEKGADO);
		assertThat(member.getAvatar()).isNull();
	}

	@ParameterizedTest
	@EnumSource(ShelfTheme.class)
	void 네_디자인_모두_고를_수_있다(ShelfTheme theme) throws Exception {
		Long me = member("look-3");

		change(me, THEME, "{\"shelfTheme\":\"" + theme + "\"}").andExpect(status().isOk())
			.andExpect(jsonPath("$.id").value(me))
			.andExpect(jsonPath("$.shelfTheme").value(theme.name()));

		assertThat(find(me).getShelfTheme()).isEqualTo(theme);
	}

	@ParameterizedTest
	@EnumSource(Avatar.class)
	void 모든_캐릭터를_고를_수_있다(Avatar avatar) throws Exception {
		Long me = member("look-4");

		change(me, AVATAR, "{\"avatar\":\"" + avatar + "\"}").andExpect(status().isOk())
			.andExpect(jsonPath("$.avatar").value(avatar.name()));

		assertThat(find(me).getAvatar()).isEqualTo(avatar);
	}

	@Test
	void 캐릭터를_null로_보내면_달마다_띠_동물로_돌아간다() throws Exception {
		Long me = member("look-5");
		change(me, AVATAR, "{\"avatar\":\"RABBIT\"}").andExpect(status().isOk());

		change(me, AVATAR, "{\"avatar\":null}").andExpect(status().isOk()).andExpect(jsonPath("$.avatar").isEmpty());

		assertThat(find(me).getAvatar()).isNull();
	}

	@Test
	void 고른_것은_다시_로그인해도_닉네임을_바꿔도_유지된다() throws Exception {
		Long me = memberService.findOrCreate("KAKAO", "look-6", "독자");
		change(me, THEME, "{\"shelfTheme\":\"SILK\"}").andExpect(status().isOk());
		change(me, AVATAR, "{\"avatar\":\"HAETAE\"}").andExpect(status().isOk()).andExpect(jsonPath("$.shelfTheme").value("SILK"));
		change(me, "/api/me", "{\"nickname\":\"책벌레\"}").andExpect(status().isOk());

		assertThat(memberService.findOrCreate("KAKAO", "look-6", "독자")).isEqualTo(me);
		assertThat(find(me)).extracting(Member::getShelfTheme, Member::getAvatar, Member::getNickname)
			.containsExactly(ShelfTheme.SILK, Avatar.HAETAE, "책벌레");
	}

	@ParameterizedTest
	@CsvSource(delimiter = '|', value = {
			THEME + "|{\"shelfTheme\":\"PURPLE\"}", THEME + "|{\"shelfTheme\":\"\"}", THEME + "|{\"shelfTheme\":null}", THEME + "|{}",
			AVATAR + "|{\"avatar\":\"CAT\"}", AVATAR + "|{\"avatar\":\"\"}", AVATAR + "|{\"avatar\":\"rabbit\"}" })
	void 목록에_없는_값은_400이고_그대로다(String url, String body) throws Exception {
		Long me = member("look-7");
		change(me, THEME, "{\"shelfTheme\":\"OAK\"}");
		change(me, AVATAR, "{\"avatar\":\"DOG\"}");

		change(me, url, body).andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("INVALID_REQUEST"));

		assertThat(find(me)).extracting(Member::getShelfTheme, Member::getAvatar).containsExactly(ShelfTheme.OAK, Avatar.DOG);
	}

	@Test
	void 남의_id를_함께_보내도_내_것만_바뀐다() throws Exception {
		Long me = member("look-8");
		Long other = member("look-9");

		change(me, THEME + "?userId=" + other, "{\"shelfTheme\":\"OAK\",\"id\":" + other + ",\"userId\":" + other + "}")
			.andExpect(status().isOk()).andExpect(jsonPath("$.id").value(me));
		change(me, AVATAR + "?userId=" + other, "{\"avatar\":\"OX\",\"id\":" + other + ",\"userId\":" + other + "}")
			.andExpect(status().isOk()).andExpect(jsonPath("$.id").value(me));

		assertThat(find(me)).extracting(Member::getShelfTheme, Member::getAvatar).containsExactly(ShelfTheme.OAK, Avatar.OX);
		assertThat(find(other)).extracting(Member::getShelfTheme, Member::getAvatar).containsExactly(ShelfTheme.CHAEKGADO, null);
	}

	@ParameterizedTest
	@ValueSource(strings = { THEME, AVATAR })
	void 비로그인과_지워진_회원은_401_CSRF_토큰이_없으면_403(String url) throws Exception {
		String body = "{\"shelfTheme\":\"OAK\",\"avatar\":\"OX\"}";
		Long me = member("look-10");

		mockMvc.perform(withCsrf(patch(url)).contentType(MediaType.APPLICATION_JSON).content(body))
			.andExpect(status().isUnauthorized()).andExpect(jsonPath("$.code").value("UNAUTHORIZED"));
		change(Long.MAX_VALUE, url, body).andExpect(status().isUnauthorized());
		mockMvc.perform(patch(url).with(oauth2Login().oauth2User(new LoginMember(me)))
				.contentType(MediaType.APPLICATION_JSON).content(body))
			.andExpect(status().isForbidden()).andExpect(jsonPath("$.code").value("INVALID_CSRF_TOKEN"));

		assertThat(find(me)).extracting(Member::getShelfTheme, Member::getAvatar).containsExactly(ShelfTheme.CHAEKGADO, null);
	}

	private ResultActions change(Long memberId, String url, String body) throws Exception {
		return mockMvc.perform(withCsrf(patch(url)).with(oauth2Login().oauth2User(new LoginMember(memberId)))
			.contentType(MediaType.APPLICATION_JSON).content(body));
	}

	private MockHttpServletRequestBuilder withCsrf(MockHttpServletRequestBuilder request) throws Exception {
		Cookie xsrf = mockMvc.perform(get("/api/me")).andReturn().getResponse().getCookie("XSRF-TOKEN");
		assertThat(xsrf).isNotNull();
		return request.cookie(xsrf).header("X-XSRF-TOKEN", xsrf.getValue());
	}

	private Long member(String oauthId) {
		return memberRepository.save(Member.create("독자", "KAKAO", oauthId)).getId();
	}

	private Member find(Long memberId) {
		return memberRepository.findById(memberId).orElseThrow();
	}

}
