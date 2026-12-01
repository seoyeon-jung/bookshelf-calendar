package com.bookshelf.calendar.auth;

import java.io.Serializable;
import java.util.Collection;
import java.util.List;
import java.util.Map;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.oauth2.core.user.OAuth2User;

/**
 * 세션에 저장되는 로그인 사용자. 우리 서비스의 memberId만 담는다.
 * 카카오 원본 응답(닉네임 등 개인정보)은 Member 생성에만 쓰고 세션에는 넣지 않는다.
 */
public record LoginMember(Long memberId) implements OAuth2User, Serializable {

	@Override
	public Map<String, Object> getAttributes() {
		return Map.of("id", memberId);
	}

	@Override
	public Collection<? extends GrantedAuthority> getAuthorities() {
		return List.of(new SimpleGrantedAuthority("ROLE_USER"));
	}

	@Override
	public String getName() {
		return String.valueOf(memberId);
	}

}
