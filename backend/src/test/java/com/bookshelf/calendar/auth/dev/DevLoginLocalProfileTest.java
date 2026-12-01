package com.bookshelf.calendar.auth.dev;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.redirectedUrl;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.bookshelf.calendar.TestcontainersConfiguration;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;

/**
 * local 프로필: GET /dev/login 한 번으로 시드 계정 세션이 생기고, 그 세션으로 /api/me 가 된다.
 */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("local")
@Import(TestcontainersConfiguration.class)
class DevLoginLocalProfileTest {

	@Autowired
	MockMvc mockMvc;

	@Test
	void local_프로필에서는_dev_login으로_시드_계정_세션이_생기고_api_me가_200() throws Exception {
		MockHttpSession session = (MockHttpSession) mockMvc.perform(get("/dev/login"))
			.andExpect(status().is3xxRedirection())
			.andExpect(redirectedUrl("http://localhost:5173"))
			.andReturn().getRequest().getSession(false);

		assertThat(session).isNotNull();

		mockMvc.perform(get("/api/me").session(session))
			.andExpect(status().isOk())
			.andExpect(jsonPath("$.nickname").value(LocalSeedMemberRunner.NICKNAME))
			.andExpect(jsonPath("$.oauthId").doesNotExist());
	}

}
