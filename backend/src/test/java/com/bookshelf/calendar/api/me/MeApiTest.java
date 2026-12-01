package com.bookshelf.calendar.api.me;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.oauth2Login;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.bookshelf.calendar.TestcontainersConfiguration;
import com.bookshelf.calendar.auth.LoginMember;
import com.bookshelf.calendar.domain.member.Member;
import com.bookshelf.calendar.domain.member.MemberRepository;
import java.nio.charset.StandardCharsets;
import java.util.Map;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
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
			.andExpect(jsonPath("$.oauthId").doesNotExist())
			.andExpect(jsonPath("$.oauthProvider").doesNotExist())
			.andExpect(jsonPath("$.createdAt").doesNotExist())
			.andReturn();

		Map<String, Object> body = jsonMapper.readValue(
			result.getResponse().getContentAsString(StandardCharsets.UTF_8), new TypeReference<>() {
			});
		assertThat(body).containsOnlyKeys("id", "nickname", "shelfVisibility");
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

}
