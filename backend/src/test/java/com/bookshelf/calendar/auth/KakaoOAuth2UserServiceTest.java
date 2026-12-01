package com.bookshelf.calendar.auth;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.bookshelf.calendar.TestcontainersConfiguration;
import com.bookshelf.calendar.domain.member.Member;
import com.bookshelf.calendar.domain.member.MemberRepository;
import com.bookshelf.calendar.domain.member.MemberService;
import java.io.InputStream;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.oauth2.client.registration.ClientRegistration;
import org.springframework.security.oauth2.client.userinfo.OAuth2UserRequest;
import org.springframework.security.oauth2.client.userinfo.OAuth2UserService;
import org.springframework.security.oauth2.core.AuthorizationGrantType;
import org.springframework.security.oauth2.core.OAuth2AccessToken;
import org.springframework.security.oauth2.core.OAuth2AuthenticationException;
import org.springframework.security.oauth2.core.user.OAuth2User;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.json.JsonMapper;

/**
 * 카카오 사용자 정보 → Member 매핑.
 * 카카오 API는 호출하지 않는다: delegate(원래는 DefaultOAuth2UserService)를 stub으로 바꾸고
 * src/test/resources/kakao/user-me.json(가짜 값) 응답을 돌려준다.
 */
@SpringBootTest
@Import(TestcontainersConfiguration.class)
class KakaoOAuth2UserServiceTest {

	@Autowired
	MemberService memberService;

	@Autowired
	MemberRepository memberRepository;

	@Autowired
	JsonMapper jsonMapper;

	@AfterEach
	void cleanUp() {
		memberRepository.deleteAllInBatch();
	}

	@Test
	void 카카오_응답의_id와_닉네임으로_Member를_만들고_LoginMember를_돌려준다() {
		OAuth2User result = serviceReturning(sample()).loadUser(kakaoRequest());

		assertThat(result).isInstanceOf(LoginMember.class);
		Long memberId = ((LoginMember) result).memberId();
		Member member = memberRepository.findById(memberId).orElseThrow();
		assertThat(member.getOauthProvider()).isEqualTo("KAKAO");
		assertThat(member.getOauthId()).isEqualTo("1234567890");
		assertThat(member.getNickname()).isEqualTo("테스트독자");
	}

	@Test
	void 반환한_principal에는_카카오_원본_정보가_없고_memberId만_있다() {
		OAuth2User result = serviceReturning(sample()).loadUser(kakaoRequest());

		Long memberId = ((LoginMember) result).memberId();
		assertThat(result.getAttributes()).containsOnlyKeys("id").containsEntry("id", memberId);
		assertThat(result.getName()).isEqualTo(String.valueOf(memberId));
		assertThat(result.getAuthorities()).extracting(Object::toString).containsExactly("ROLE_USER");
	}

	@Test
	void 같은_카카오_id로_두_번_로그인하면_같은_Member다() {
		KakaoOAuth2UserService service = serviceReturning(sample());

		Long first = ((LoginMember) service.loadUser(kakaoRequest())).memberId();
		Long second = ((LoginMember) service.loadUser(kakaoRequest())).memberId();

		assertThat(second).isEqualTo(first);
		assertThat(memberRepository.count()).isEqualTo(1);
	}

	@Test
	void 닉네임이_없으면_기본_닉네임으로_만든다() {
		Map<String, Object> attributes = sample();
		attributes.remove("kakao_account");

		LoginMember result = (LoginMember) serviceReturning(attributes).loadUser(kakaoRequest());

		assertThat(memberRepository.findById(result.memberId()).orElseThrow().getNickname())
			.isEqualTo(KakaoOAuth2UserService.DEFAULT_NICKNAME);
	}

	@Test
	void 닉네임이_50자를_넘으면_50자로_자른다() {
		Map<String, Object> attributes = sample();
		String longNickname = "가".repeat(60);
		attributes.put("kakao_account", Map.of("profile", Map.of("nickname", longNickname)));

		LoginMember result = (LoginMember) serviceReturning(attributes).loadUser(kakaoRequest());

		assertThat(memberRepository.findById(result.memberId()).orElseThrow().getNickname())
			.isEqualTo("가".repeat(50));
	}

	@Test
	void 응답에_id가_없으면_로그인_실패() {
		Map<String, Object> attributes = sample();
		attributes.put("id", null);

		assertThatThrownBy(() -> serviceReturning(attributes).loadUser(kakaoRequest()))
			.isInstanceOf(OAuth2AuthenticationException.class);
		assertThat(memberRepository.count()).isZero();
	}

	private KakaoOAuth2UserService serviceReturning(Map<String, Object> attributes) {
		OAuth2UserService<OAuth2UserRequest, OAuth2User> stubDelegate = request -> new StubOAuth2User(attributes);
		return new KakaoOAuth2UserService(stubDelegate, memberService);
	}

	private Map<String, Object> sample() {
		try (InputStream in = getClass().getResourceAsStream("/kakao/user-me.json")) {
			return new LinkedHashMap<>(jsonMapper.readValue(in, new TypeReference<Map<String, Object>>() {
			}));
		} catch (java.io.IOException e) {
			throw new IllegalStateException(e);
		}
	}

	private static OAuth2UserRequest kakaoRequest() {
		ClientRegistration registration = ClientRegistration.withRegistrationId("kakao")
			.clientId("test-client-id")
			.authorizationGrantType(AuthorizationGrantType.AUTHORIZATION_CODE)
			.redirectUri("{baseUrl}/login/oauth2/code/{registrationId}")
			.authorizationUri("https://kauth.kakao.com/oauth/authorize")
			.tokenUri("https://kauth.kakao.com/oauth/token")
			.userInfoUri("https://kapi.kakao.com/v2/user/me")
			.userNameAttributeName("id")
			.build();
		OAuth2AccessToken token = new OAuth2AccessToken(OAuth2AccessToken.TokenType.BEARER, "fake-token",
			Instant.now(), Instant.now().plusSeconds(60));
		return new OAuth2UserRequest(registration, token);
	}

	/**
	 * DefaultOAuth2User는 name 속성(id)이 null이면 생성자에서 예외가 나므로,
	 * "id 없는 응답" 케이스까지 넘길 수 있게 attributes를 그대로 돌려주는 stub을 쓴다.
	 */
	private record StubOAuth2User(Map<String, Object> attributes) implements OAuth2User {

		@Override
		public Map<String, Object> getAttributes() {
			return attributes;
		}

		@Override
		public List<SimpleGrantedAuthority> getAuthorities() {
			return List.of(new SimpleGrantedAuthority("OAUTH2_USER"));
		}

		@Override
		public String getName() {
			return String.valueOf(attributes.get("id"));
		}
	}

}
