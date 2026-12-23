package com.bookshelf.calendar.api.me;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.BDDMockito.given;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.cookie;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.bookshelf.calendar.TestcontainersConfiguration;
import com.bookshelf.calendar.auth.LoginMember;
import com.bookshelf.calendar.domain.member.Member;
import com.bookshelf.calendar.domain.member.MemberRepository;
import com.bookshelf.calendar.domain.member.MemberService;
import com.bookshelf.calendar.external.kakao.KakaoUnlinkClient;
import jakarta.servlet.http.Cookie;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.simple.SimpleJdbcInsert;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextImpl;
import org.springframework.security.oauth2.client.authentication.OAuth2AuthenticationToken;
import org.springframework.security.web.context.HttpSessionSecurityContextRepository;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

/**
 * 회원 탈퇴 DELETE /api/me (#124). 카카오는 가짜(@MockitoBean)로 바꿔 실제로 호출하지 않는다.
 * csrf() 헬퍼를 쓰지 않는 이유는 CsrfLogoutTest 참고.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
class MeWithdrawApiTest {

	private static final List<String> TABLES = List.of("reading_log", "reading_cycle", "user_book");

	@Autowired
	MockMvc mockMvc;

	@Autowired
	MemberRepository memberRepository;

	@Autowired
	MemberService memberService;

	@Autowired
	JdbcTemplate jdbcTemplate;

	@MockitoBean
	KakaoUnlinkClient kakaoUnlinkClient;

	@AfterEach
	void cleanUp() {
		TABLES.forEach(table -> jdbcTemplate.update("DELETE FROM " + table));
		jdbcTemplate.update("DELETE FROM book");
		memberRepository.deleteAllInBatch();
	}

	@Test
	void 탈퇴하면_내_기록과_계정이_지워지고_세션이_끝난다() throws Exception {
		given(kakaoUnlinkClient.unlink("wd-1")).willReturn(true);
		Long me = member("wd-1");
		readBook(me, yes24Book(1));
		readBook(me, customBook(me));
		MockHttpSession session = session(me);

		withdraw(session).andExpect(status().isOk())
			.andExpect(jsonPath("$.kakaoUnlinked").value(true))
			.andExpect(cookie().maxAge("JSESSIONID", 0));

		assertThat(session.isInvalid()).isTrue();
		assertThat(rows(me)).isEqualTo(List.of(0, 0, 0));
		assertThat(memberRepository.existsById(me)).isFalse();
		assertThat(count("SELECT COUNT(*) FROM book WHERE source = 'CUSTOM'")).isZero();
		verify(kakaoUnlinkClient).unlink("wd-1");
	}

	@Test
	void 같은_책을_가진_다른_회원의_데이터와_YES24_책은_그대로다() throws Exception {
		Long me = member("wd-2");
		Long other = member("wd-3");
		long shared = yes24Book(2);
		readBook(me, shared);
		readBook(other, shared);
		readBook(other, customBook(other));

		// 남의 id를 함께 보내도 무시한다
		mockMvc.perform(withCsrf(delete("/api/me").param("userId", String.valueOf(other)), session(me)))
			.andExpect(status().isOk());

		assertThat(rows(me)).isEqualTo(List.of(0, 0, 0));
		assertThat(rows(other)).isEqualTo(List.of(2, 2, 2));
		assertThat(memberRepository.existsById(other)).isTrue();
		assertThat(count("SELECT COUNT(*) FROM book WHERE id = ?", shared)).isEqualTo(1);
		assertThat(count("SELECT COUNT(*) FROM book WHERE owner_user_id = ?", other)).isEqualTo(1);
	}

	@Test
	void 중간에_실패하면_아무것도_지워지지_않고_카카오도_부르지_않는다() throws Exception {
		Long me = member("wd-4");
		Long other = member("wd-5");
		long custom = customBook(me);
		readBook(me, custom);
		// 규칙상 생기지 않는 상태(남의 CUSTOM 책을 담음)를 직접 만들어, 책을 지우는 4번째 문장이 FK 위반으로 실패하게 한다
		readBook(other, custom);
		MockHttpSession session = session(me);

		withdraw(session).andExpect(status().isInternalServerError());

		assertThat(rows(me)).isEqualTo(List.of(1, 1, 1));
		assertThat(memberRepository.existsById(me)).isTrue();
		assertThat(session.isInvalid()).isFalse();
		verify(kakaoUnlinkClient, never()).unlink(any());
	}

	@Test
	void 카카오_연결_끊기가_실패해도_탈퇴는_되고_결과로_알린다() throws Exception {
		given(kakaoUnlinkClient.unlink("wd-6")).willReturn(false);
		Long me = member("wd-6");
		MockHttpSession session = session(me);

		withdraw(session).andExpect(status().isOk()).andExpect(jsonPath("$.kakaoUnlinked").value(false));

		assertThat(memberRepository.existsById(me)).isFalse();
		assertThat(session.isInvalid()).isTrue();
	}

	@Test
	void 카카오_회원이_아니면_연결_끊기를_부르지_않는다() throws Exception {
		Long me = memberRepository.save(Member.create("개발용", "LOCAL", "wd-seed")).getId();

		withdraw(session(me)).andExpect(status().isOk()).andExpect(jsonPath("$.kakaoUnlinked").value(true));

		verify(kakaoUnlinkClient, never()).unlink(any());
	}

	@Test
	void 비로그인은_401_CSRF_토큰이_없으면_403이고_그대로다() throws Exception {
		Long me = member("wd-7");

		withdraw(new MockHttpSession()).andExpect(status().isUnauthorized());
		mockMvc.perform(delete("/api/me").session(session(me)))
			.andExpect(status().isForbidden())
			.andExpect(jsonPath("$.code").value("INVALID_CSRF_TOKEN"));

		assertThat(memberRepository.existsById(me)).isTrue();
	}

	@Test
	void 다른_기기에_남은_세션은_읽기도_쓰기도_401이다() throws Exception {
		Long me = member("wd-8");
		long userBookId = readBook(me, yes24Book(8));
		yes24Book(9);
		MockHttpSession otherDevice = session(me);
		withdraw(session(me)).andExpect(status().isOk());

		mockMvc.perform(get("/api/me").session(otherDevice)).andExpect(status().isUnauthorized());
		withdraw(otherDevice).andExpect(status().isUnauthorized());
		postJson(otherDevice, "/api/me/books", "{\"itemId\":" + itemId(9) + ",\"status\":\"READING\"}")
			.andExpect(status().isUnauthorized());
		postJson(otherDevice, "/api/me/books", "{\"itemId\":" + itemId(9) + ",\"status\":\"WISH\"}")
			.andExpect(status().isUnauthorized())
			.andExpect(jsonPath("$.code").value("UNAUTHORIZED"));
		postJson(otherDevice, "/api/me/logs", "{\"userBookId\":" + userBookId + ",\"readDate\":\"2026-11-05\"}")
			.andExpect(status().isUnauthorized());
		assertThat(rows(me)).isEqualTo(List.of(0, 0, 0));
	}

	@Test
	void 같은_카카오_계정으로_다시_가입하면_빈_책장으로_시작한다() throws Exception {
		Long before = member("wd-9");
		readBook(before, yes24Book(10));
		withdraw(session(before)).andExpect(status().isOk());

		Long after = memberService.findOrCreate("KAKAO", "wd-9", "독자");

		assertThat(after).isNotEqualTo(before);
		assertThat(rows(after)).isEqualTo(List.of(0, 0, 0));
	}

	// --- 도우미 ---

	private ResultActions withdraw(MockHttpSession session) throws Exception {
		return mockMvc.perform(withCsrf(delete("/api/me"), session));
	}

	private ResultActions postJson(MockHttpSession session, String url, String body) throws Exception {
		return mockMvc.perform(withCsrf(post(url), session).contentType(MediaType.APPLICATION_JSON).content(body));
	}

	private MockHttpServletRequestBuilder withCsrf(MockHttpServletRequestBuilder request, MockHttpSession session)
			throws Exception {
		Cookie xsrf = mockMvc.perform(get("/api/me")).andReturn().getResponse().getCookie("XSRF-TOKEN");
		assertThat(xsrf).isNotNull();
		return request.session(session).cookie(xsrf).header("X-XSRF-TOKEN", xsrf.getValue());
	}

	private static MockHttpSession session(Long memberId) {
		MockHttpSession session = new MockHttpSession();
		session.setAttribute(HttpSessionSecurityContextRepository.SPRING_SECURITY_CONTEXT_KEY,
				new SecurityContextImpl(new OAuth2AuthenticationToken(new LoginMember(memberId),
						List.of(new SimpleGrantedAuthority("ROLE_USER")), "kakao")));
		return session;
	}

	private Long member(String oauthId) {
		return memberRepository.save(Member.create("독자", "KAKAO", oauthId)).getId();
	}

	private static long itemId(int n) {
		return 928000000L + n;
	}

	private long yes24Book(int n) {
		return insert("book", Map.of("source", "YES24", "isbn13", "978" + String.format("%010d", itemId(n)),
				"yes24_item_id", itemId(n), "created_at", LocalDateTime.of(2026, 1, 1, 0, 0)));
	}

	private long customBook(Long owner) {
		return insert("book", Map.of("source", "CUSTOM", "owner_user_id", owner, "custom_title", "직접 넣은 책",
				"created_at", LocalDateTime.of(2026, 1, 1, 0, 0)));
	}

	/** 읽는 중인 책 + 회독 1 + 기록 1. 서재 항목 id를 돌려준다 */
	private long readBook(Long memberId, long bookId) {
		long userBookId = insert("user_book", Map.of("user_id", memberId, "book_id", bookId, "status", "READING",
				"created_at", LocalDateTime.of(2026, 11, 1, 0, 0)));
		long cycleId = insert("reading_cycle", Map.of("user_book_id", userBookId, "user_id", memberId, "cycle_no", 1,
				"started_at", LocalDate.of(2026, 11, 1)));
		insert("reading_log", Map.of("cycle_id", cycleId, "user_id", memberId, "read_date",
				LocalDate.of(2026, 11, 2), "memo", "메모"));
		return userBookId;
	}

	private long insert(String table, Map<String, Object> values) {
		return new SimpleJdbcInsert(jdbcTemplate).withTableName(table)
			.usingColumns(values.keySet().toArray(String[]::new))
			.usingGeneratedKeyColumns("id")
			.executeAndReturnKey(new HashMap<>(values))
			.longValue();
	}

	/** 그 회원의 기록·회독·서재 행 수 */
	private List<Integer> rows(Long memberId) {
		return TABLES.stream().map(table -> count("SELECT COUNT(*) FROM " + table + " WHERE user_id = ?", memberId)).toList();
	}

	private int count(String sql, Object... args) {
		return jdbcTemplate.queryForObject(sql, Integer.class, args);
	}

}
