package com.bookshelf.calendar.auth.app;

import com.bookshelf.calendar.auth.SecurityErrorResponder;
import com.github.benmanes.caffeine.cache.Ticker;
import jakarta.servlet.http.HttpServletRequest;
import java.time.Duration;
import java.util.List;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.annotation.Order;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.UsernamePasswordAuthenticationFilter;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.CorsUtils;

/**
 * 앱 요청 전용 필터 체인 (#174). 웹(쿠키) 요청은 여기 걸리지 않고 SecurityConfig의 체인이 그대로 처리한다.
 * <p>
 * CSRF는 브라우저가 쿠키를 자동으로 붙여 보내는 것을 노린다. 이 체인은 세션 쿠키를 보지 않고 앱이 직접 넣은 토큰만 보므로
 * CSRF 검사가 필요 없다. 쿠키와 토큰이 함께 와도 토큰만 본다.
 */
@Configuration(proxyBeanMethods = false)
public class AppSecurityConfig {

	static final String TOKEN_PATH = "/api/app/token";

	@Bean
	@Order(1)
	SecurityFilterChain appSecurityFilterChain(HttpSecurity http, AppTokenService appTokenService,
			SecurityErrorResponder errorResponder,
			@Value("${app.native.allowed-origins}") List<String> allowedOrigins) throws Exception {
		CorsConfiguration cors = cors(allowedOrigins);
		http
			.securityMatcher(AppSecurityConfig::isAppRequest)
			.authorizeHttpRequests(auth -> auth
				// 코드 교환은 아직 토큰이 없다. 코드와 verifier가 모두 맞아야 하고 쿠키는 쓰지 않는다
				.requestMatchers(HttpMethod.POST, TOKEN_PATH).permitAll()
				.anyRequest().authenticated())
			.cors(config -> config.configurationSource(request -> cors))
			.csrf(csrf -> csrf.disable())
			.logout(logout -> logout.disable())
			.sessionManagement(session -> session.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
			.addFilterBefore(new AppTokenAuthenticationFilter(appTokenService), UsernamePasswordAuthenticationFilter.class)
			.exceptionHandling(exceptions -> exceptions
				.authenticationEntryPoint(errorResponder)
				.accessDeniedHandler(errorResponder));
		return http.build();
	}

	@Bean
	AppLoginCodes appLoginCodes() {
		return new AppLoginCodes(Ticker.systemTicker());
	}

	@Bean
	AppLoginFlow appLoginFlow(AppLoginCodes codes, @Value("${app.frontend-url}") String frontendUrl) {
		return new AppLoginFlow(codes, frontendUrl);
	}

	/** 토큰이 있는 요청, 코드 교환, 그리고 그 둘에 앞서 웹뷰가 보내는 CORS 사전 요청(OPTIONS) */
	private static boolean isAppRequest(HttpServletRequest request) {
		String path = request.getRequestURI();
		return path.startsWith("/api/")
				&& (AppTokenAuthenticationFilter.hasBearer(request) || path.equals(TOKEN_PATH)
						|| CorsUtils.isPreFlightRequest(request));
	}

	/** 앱 화면의 주소(origin)만 정확히 허용한다. 쿠키는 허용하지 않는다 */
	private static CorsConfiguration cors(List<String> allowedOrigins) {
		CorsConfiguration cors = new CorsConfiguration();
		cors.setAllowedOrigins(allowedOrigins);
		cors.setAllowedMethods(List.of("GET", "POST", "PATCH", "DELETE"));
		cors.setAllowedHeaders(List.of(HttpHeaders.AUTHORIZATION, HttpHeaders.CONTENT_TYPE));
		cors.setAllowCredentials(false);
		cors.setMaxAge(Duration.ofHours(1));
		return cors;
	}

}
