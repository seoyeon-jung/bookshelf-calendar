package com.bookshelf.calendar.auth.dev;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.bookshelf.calendar.TestcontainersConfiguration;
import com.bookshelf.calendar.domain.member.MemberRepository;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.ApplicationContext;
import org.springframework.context.annotation.Import;
import org.springframework.test.web.servlet.MockMvc;

/**
 * 기본(test) 프로필: 개발용 로그인 경로·시드 계정이 생기지 않아야 한다.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
class DevLoginDefaultProfileTest {

	@Autowired
	MockMvc mockMvc;

	@Autowired
	ApplicationContext context;

	@Autowired
	MemberRepository memberRepository;

	@Test
	void 기본_프로필에서는_dev_login이_인증되지_않은_요청으로_401() throws Exception {
		mockMvc.perform(get("/dev/login"))
			.andExpect(status().isUnauthorized())
			.andExpect(jsonPath("$.code").value("UNAUTHORIZED"));
	}

	@Test
	void 기본_프로필에서는_개발용_로그인_빈이_없다() {
		assertThat(context.getBeanNamesForType(DevLoginController.class)).isEmpty();
		assertThat(context.getBeanNamesForType(LocalSeedMemberRunner.class)).isEmpty();
		assertThat(context.getBeanNamesForType(DevLoginSecurityConfig.class)).isEmpty();
	}

	@Test
	void 기본_프로필에서는_시드_계정이_없다() {
		assertThat(memberRepository.findByOauthProviderAndOauthId(
			LocalSeedMemberRunner.PROVIDER, LocalSeedMemberRunner.OAUTH_ID)).isEmpty();
	}

}
