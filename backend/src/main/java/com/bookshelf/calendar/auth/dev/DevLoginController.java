package com.bookshelf.calendar.auth.dev;

import com.bookshelf.calendar.auth.LoginMember;
import com.bookshelf.calendar.domain.member.Member;
import com.bookshelf.calendar.domain.member.MemberRepository;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Profile;
import org.springframework.security.core.context.SecurityContext;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.core.context.SecurityContextHolderStrategy;
import org.springframework.security.oauth2.client.authentication.OAuth2AuthenticationToken;
import org.springframework.security.web.context.HttpSessionSecurityContextRepository;
import org.springframework.security.web.context.SecurityContextRepository;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.GetMapping;

/**
 * local 프로필 전용 개발 로그인. GET /dev/login 이면 시드 계정으로 세션 로그인 후 프론트로 리다이렉트한다.
 * 카카오 로그인과 같은 형태(OAuth2AuthenticationToken + LoginMember)로 세션에 저장해서, 이후 코드는 둘을 구분하지 않는다.
 */
@Profile("local")
@Controller
public class DevLoginController {

	private final MemberRepository memberRepository;
	private final String frontendUrl;
	private final SecurityContextHolderStrategy securityContextHolderStrategy =
		SecurityContextHolder.getContextHolderStrategy();
	private final SecurityContextRepository securityContextRepository = new HttpSessionSecurityContextRepository();

	public DevLoginController(MemberRepository memberRepository, @Value("${app.frontend-url}") String frontendUrl) {
		this.memberRepository = memberRepository;
		this.frontendUrl = frontendUrl;
	}

	@GetMapping("/dev/login")
	public String login(HttpServletRequest request, HttpServletResponse response) {
		Member seed = memberRepository.findByOauthProviderAndOauthId(
				LocalSeedMemberRunner.PROVIDER, LocalSeedMemberRunner.OAUTH_ID)
			.orElseThrow(() -> new IllegalStateException("local 시드 계정이 없습니다."));

		LoginMember principal = new LoginMember(seed.getId());
		SecurityContext context = securityContextHolderStrategy.createEmptyContext();
		context.setAuthentication(new OAuth2AuthenticationToken(principal, principal.getAuthorities(), "local"));
		securityContextHolderStrategy.setContext(context);

		// 세션 고정 공격 방지: 로그인 전 세션이 있었다면 세션 ID를 바꾼다
		if (request.getSession(false) != null) {
			request.changeSessionId();
		}
		securityContextRepository.saveContext(context, request, response);
		return "redirect:" + frontendUrl;
	}

}
