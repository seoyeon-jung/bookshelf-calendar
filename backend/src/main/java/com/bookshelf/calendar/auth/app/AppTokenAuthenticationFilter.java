package com.bookshelf.calendar.auth.app;

import com.bookshelf.calendar.auth.LoginMember;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import org.springframework.http.HttpHeaders;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContext;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.filter.OncePerRequestFilter;

/**
 * Authorization: Bearer 토큰을 확인해 로그인 사용자(LoginMember)로 바꾼다. 컨트롤러는 웹과 앱을 구분하지 않는다.
 * 토큰이 틀리면 인증 없이 지나가고, 뒤에서 401이 된다 (쿠키로 대신 로그인하지 않는다).
 */
final class AppTokenAuthenticationFilter extends OncePerRequestFilter {

	private static final String PREFIX = "Bearer ";

	private final AppTokenService appTokenService;

	AppTokenAuthenticationFilter(AppTokenService appTokenService) {
		this.appTokenService = appTokenService;
	}

	static boolean hasBearer(HttpServletRequest request) {
		String header = request.getHeader(HttpHeaders.AUTHORIZATION);
		return header != null && header.regionMatches(true, 0, PREFIX, 0, PREFIX.length());
	}

	static String token(HttpServletRequest request) {
		return request.getHeader(HttpHeaders.AUTHORIZATION).substring(PREFIX.length()).strip();
	}

	@Override
	protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain filterChain)
			throws ServletException, IOException {
		if (hasBearer(request)) {
			appTokenService.authenticate(token(request)).ifPresent(memberId -> {
				LoginMember member = new LoginMember(memberId);
				SecurityContext context = SecurityContextHolder.createEmptyContext();
				context.setAuthentication(
						UsernamePasswordAuthenticationToken.authenticated(member, null, member.getAuthorities()));
				SecurityContextHolder.setContext(context);
			});
		}
		filterChain.doFilter(request, response);
	}

}
