package com.bookshelf.calendar.auth;

import com.bookshelf.calendar.auth.app.AppLoginFlow;
import com.bookshelf.calendar.domain.member.MemberService;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpStatus;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.ObjectPostProcessor;
import org.springframework.security.oauth2.client.registration.ClientRegistrationRepository;
import org.springframework.security.oauth2.client.userinfo.DefaultOAuth2UserService;
import org.springframework.security.oauth2.client.web.OAuth2LoginAuthenticationFilter;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.SavedRequestAwareAuthenticationSuccessHandler;
import org.springframework.security.web.authentication.SimpleUrlAuthenticationFailureHandler;
import org.springframework.security.web.authentication.logout.HttpStatusReturningLogoutSuccessHandler;
import org.springframework.security.web.authentication.www.BasicAuthenticationFilter;

/**
 * 세션 쿠키 기반 인증 + 카카오 oauth2Login + SPA용 쿠키 CSRF.
 * 앱 로그인(#174)은 oauth2Login에 AppLoginFlow를 끼워 넣고, 앱의 토큰 요청은 AppSecurityConfig(별도 필터 체인)가 맡는다.
 * local 프로필 전용 개발 로그인 규칙은 DevLoginSecurityConfig(별도 필터 체인)에 있다.
 */
@Configuration(proxyBeanMethods = false)
public class SecurityConfig {

	@Bean
	SecurityFilterChain securityFilterChain(HttpSecurity http, SecurityErrorResponder errorResponder,
		KakaoOAuth2UserService kakaoOAuth2UserService, AppLoginFlow appLoginFlow,
		ClientRegistrationRepository clientRegistrationRepository,
		@Value("${app.frontend-url}") String frontendUrl) throws Exception {
		http
			.authorizeHttpRequests(auth -> auth
				// 컨트롤러 예외 등으로 /error 에 디스패치될 때 원래 상태코드(404, 500 등)가 401로 바뀌지 않게 한다
				.requestMatchers("/error").permitAll()
				.anyRequest().authenticated())
			// XSRF-TOKEN 쿠키(JS가 읽을 수 있음)를 프론트가 X-XSRF-TOKEN 헤더로 되돌려 보낸다
			.csrf(csrf -> csrf.spa())
			.addFilterAfter(new CsrfCookieFilter(), BasicAuthenticationFilter.class)
			.oauth2Login(oauth2 -> oauth2
				.userInfoEndpoint(userInfo -> userInfo.userService(kakaoOAuth2UserService))
				.authorizationEndpoint(endpoint -> endpoint
					.authorizationRequestResolver(appLoginFlow.requestResolver(clientRegistrationRepository))
					.authorizationRequestRepository(appLoginFlow.requestRepository()))
				.successHandler(appLoginFlow.successHandler(webSuccessHandler(frontendUrl)))
				.failureHandler(appLoginFlow.failureHandler(
					new SimpleUrlAuthenticationFailureHandler(frontendUrl + "/?login=error")))
				.withObjectPostProcessor(new ObjectPostProcessor<OAuth2LoginAuthenticationFilter>() {
					@Override
					public <O extends OAuth2LoginAuthenticationFilter> O postProcess(O filter) {
						filter.setSecurityContextRepository(appLoginFlow.securityContextRepository());
						return filter;
					}
				}))
			.logout(logout -> logout
				.invalidateHttpSession(true)
				.deleteCookies("JSESSIONID")
				.logoutSuccessHandler(new HttpStatusReturningLogoutSuccessHandler(HttpStatus.NO_CONTENT)))
			.exceptionHandling(exceptions -> exceptions
				.authenticationEntryPoint(errorResponder)
				.accessDeniedHandler(errorResponder));
		return http.build();
	}

	/** 외부 redirect 파라미터를 받지 않고 항상 프론트 첫 화면으로 보낸다 (오픈 리다이렉트 방지) */
	private static SavedRequestAwareAuthenticationSuccessHandler webSuccessHandler(String frontendUrl) {
		SavedRequestAwareAuthenticationSuccessHandler handler = new SavedRequestAwareAuthenticationSuccessHandler();
		handler.setDefaultTargetUrl(frontendUrl);
		handler.setAlwaysUseDefaultTargetUrl(true);
		return handler;
	}

	@Bean
	KakaoOAuth2UserService kakaoOAuth2UserService(MemberService memberService) {
		return new KakaoOAuth2UserService(new DefaultOAuth2UserService(), memberService);
	}

}
