package com.bookshelf.calendar.auth;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import org.springframework.security.web.csrf.CsrfToken;
import org.springframework.web.filter.OncePerRequestFilter;

/**
 * CSRF 토큰은 기본적으로 "누가 읽을 때" 만들어진다(지연 로딩). SPA는 서버 템플릿에서 토큰을 읽지 않으므로
 * 그대로 두면 XSRF-TOKEN 쿠키가 발급되지 않는 요청이 생긴다. 매 요청에서 토큰을 한 번 읽어 쿠키 발급을 보장한다.
 */
final class CsrfCookieFilter extends OncePerRequestFilter {

	@Override
	protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain filterChain)
		throws ServletException, IOException {
		CsrfToken csrfToken = (CsrfToken) request.getAttribute(CsrfToken.class.getName());
		if (csrfToken != null) {
			csrfToken.getToken();
		}
		filterChain.doFilter(request, response);
	}

}
