package com.bookshelf.calendar.auth;

import com.bookshelf.calendar.domain.member.MemberService;
import java.util.Map;
import org.springframework.security.oauth2.client.userinfo.OAuth2UserRequest;
import org.springframework.security.oauth2.client.userinfo.OAuth2UserService;
import org.springframework.security.oauth2.core.OAuth2AuthenticationException;
import org.springframework.security.oauth2.core.OAuth2Error;
import org.springframework.security.oauth2.core.user.OAuth2User;

/**
 * 카카오 사용자 정보(/v2/user/me) → Member 조회·생성 → LoginMember.
 * 실제 HTTP 호출은 delegate(DefaultOAuth2UserService)가 하고, 여기서는 응답에서 회원번호(id)와 닉네임만 꺼낸다.
 * delegate를 주입받기 때문에 테스트에서는 카카오를 호출하지 않는 stub으로 바꿀 수 있다.
 */
public class KakaoOAuth2UserService implements OAuth2UserService<OAuth2UserRequest, OAuth2User> {

	static final String PROVIDER = "KAKAO";
	static final String REGISTRATION_ID = "kakao";
	static final String DEFAULT_NICKNAME = "독서잉 독자";
	static final int NICKNAME_MAX_LENGTH = 50;

	private final OAuth2UserService<OAuth2UserRequest, OAuth2User> delegate;
	private final MemberService memberService;

	public KakaoOAuth2UserService(OAuth2UserService<OAuth2UserRequest, OAuth2User> delegate,
		MemberService memberService) {
		this.delegate = delegate;
		this.memberService = memberService;
	}

	@Override
	public OAuth2User loadUser(OAuth2UserRequest userRequest) throws OAuth2AuthenticationException {
		if (!REGISTRATION_ID.equals(userRequest.getClientRegistration().getRegistrationId())) {
			throw new OAuth2AuthenticationException(new OAuth2Error("unsupported_provider"));
		}
		Map<String, Object> attributes = delegate.loadUser(userRequest).getAttributes();

		String oauthId = extractId(attributes);
		String nickname = extractNickname(attributes);
		Long memberId = memberService.findOrCreate(PROVIDER, oauthId, nickname);
		return new LoginMember(memberId);
	}

	private static String extractId(Map<String, Object> attributes) {
		Object id = attributes.get("id");
		if (id == null) {
			throw new OAuth2AuthenticationException(new OAuth2Error("invalid_user_info", "카카오 회원번호가 없습니다.", null));
		}
		return String.valueOf(id);
	}

	/** kakao_account.profile.nickname. 동의하지 않았거나 비어 있으면 기본 닉네임 */
	private static String extractNickname(Map<String, Object> attributes) {
		if (attributes.get("kakao_account") instanceof Map<?, ?> account
			&& account.get("profile") instanceof Map<?, ?> profile
			&& profile.get("nickname") instanceof String nickname
			&& !nickname.isBlank()) {
			return truncate(nickname.strip());
		}
		return DEFAULT_NICKNAME;
	}

	/** users.nickname은 VARCHAR(50)이고 MySQL은 글자(코드 포인트) 단위로 센다. 이모지가 반으로 잘리지 않게 코드 포인트로 자른다 */
	private static String truncate(String nickname) {
		if (nickname.codePointCount(0, nickname.length()) <= NICKNAME_MAX_LENGTH) {
			return nickname;
		}
		return nickname.substring(0, nickname.offsetByCodePoints(0, NICKNAME_MAX_LENGTH));
	}

}
