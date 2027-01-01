package com.bookshelf.calendar.auth.app;

import com.bookshelf.calendar.auth.LoginMember;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.servlet.http.HttpSession;
import java.io.IOException;
import java.util.regex.Pattern;
import org.springframework.security.core.context.SecurityContext;
import org.springframework.security.oauth2.client.registration.ClientRegistrationRepository;
import org.springframework.security.oauth2.client.web.AuthorizationRequestRepository;
import org.springframework.security.oauth2.client.web.DefaultOAuth2AuthorizationRequestResolver;
import org.springframework.security.oauth2.client.web.HttpSessionOAuth2AuthorizationRequestRepository;
import org.springframework.security.oauth2.client.web.OAuth2AuthorizationRequestRedirectFilter;
import org.springframework.security.oauth2.client.web.OAuth2AuthorizationRequestResolver;
import org.springframework.security.oauth2.core.endpoint.OAuth2AuthorizationRequest;
import org.springframework.security.web.authentication.AuthenticationFailureHandler;
import org.springframework.security.web.authentication.AuthenticationSuccessHandler;
import org.springframework.security.web.context.DelegatingSecurityContextRepository;
import org.springframework.security.web.context.HttpSessionSecurityContextRepository;
import org.springframework.security.web.context.RequestAttributeSecurityContextRepository;
import org.springframework.security.web.context.SecurityContextRepository;

/**
 * 카카오 로그인(oauth2Login)에 앱 로그인을 끼워 넣는 부분 (#174). 웹 로그인은 원래 동작 그대로 지나간다.
 * <ol>
 * <li>시작: /oauth2/authorization/kakao?app_challenge=... 이면 challenge를 <b>그 로그인 요청</b>에 붙인다.
 * 세션에 따로 두면, 앱 로그인을 그만둔 뒤 같은 브라우저에서 웹으로 로그인할 때 앱으로 튄다</li>
 * <li>돌아옴: 카카오가 state와 함께 돌려보내면 붙여 둔 challenge를 꺼낸다</li>
 * <li>끝: 앱 로그인이면 브라우저 세션에 로그인을 저장하지 않고 일회용 코드만 앱에 넘긴다.
 * 그래서 브라우저에 로그인이 남지 않고, 원래 있던 웹 로그인도 지워지지 않는다</li>
 * </ol>
 * 돌아갈 주소는 서버 설정(app.frontend-url)으로만 정한다 (오픈 리다이렉트 방지).
 */
public class AppLoginFlow {

	static final String CHALLENGE_PARAM = "app_challenge";
	static final String RETURN_PATH = "/app/login";
	private static final String CHALLENGE_ATTRIBUTE = AppLoginFlow.class.getName() + ".challenge";
	/** SHA-256을 base64url로 쓴 길이 */
	private static final Pattern CHALLENGE = Pattern.compile("[A-Za-z0-9_-]{43}");

	private final AppLoginCodes codes;
	private final String returnUrl;

	AppLoginFlow(AppLoginCodes codes, String frontendUrl) {
		this.codes = codes;
		this.returnUrl = frontendUrl + RETURN_PATH;
	}

	public OAuth2AuthorizationRequestResolver requestResolver(ClientRegistrationRepository registrations) {
		DefaultOAuth2AuthorizationRequestResolver resolver = new DefaultOAuth2AuthorizationRequestResolver(registrations,
				OAuth2AuthorizationRequestRedirectFilter.DEFAULT_AUTHORIZATION_REQUEST_BASE_URI);
		return new OAuth2AuthorizationRequestResolver() {

			@Override
			public OAuth2AuthorizationRequest resolve(HttpServletRequest request) {
				return attach(request, resolver.resolve(request));
			}

			@Override
			public OAuth2AuthorizationRequest resolve(HttpServletRequest request, String registrationId) {
				return attach(request, resolver.resolve(request, registrationId));
			}
		};
	}

	/** 형식이 틀린 challenge는 로그인을 시작하지 않는다 (null이면 일반 요청으로 취급되어 거부된다) */
	private static OAuth2AuthorizationRequest attach(HttpServletRequest request, OAuth2AuthorizationRequest resolved) {
		// 로그인 시작이 아닌 요청의 파라미터는 읽지 않는다. 인코딩이 깨진 검색어는 컨트롤러가 400으로 처리해야 한다
		if (resolved == null) {
			return null;
		}
		String challenge = request.getParameter(CHALLENGE_PARAM);
		if (challenge == null) {
			return resolved;
		}
		if (!CHALLENGE.matcher(challenge).matches()) {
			return null;
		}
		return OAuth2AuthorizationRequest.from(resolved)
			.attributes(attributes -> attributes.put(CHALLENGE_ATTRIBUTE, challenge))
			.build();
	}

	public AuthorizationRequestRepository<OAuth2AuthorizationRequest> requestRepository() {
		HttpSessionOAuth2AuthorizationRequestRepository session = new HttpSessionOAuth2AuthorizationRequestRepository();
		return new AuthorizationRequestRepository<>() {

			@Override
			public OAuth2AuthorizationRequest loadAuthorizationRequest(HttpServletRequest request) {
				return session.loadAuthorizationRequest(request);
			}

			@Override
			public void saveAuthorizationRequest(OAuth2AuthorizationRequest authorizationRequest,
					HttpServletRequest request, HttpServletResponse response) {
				session.saveAuthorizationRequest(authorizationRequest, request, response);
			}

			@Override
			public OAuth2AuthorizationRequest removeAuthorizationRequest(HttpServletRequest request,
					HttpServletResponse response) {
				OAuth2AuthorizationRequest removed = session.removeAuthorizationRequest(request, response);
				if (removed != null) {
					request.setAttribute(CHALLENGE_ATTRIBUTE, removed.getAttribute(CHALLENGE_ATTRIBUTE));
				}
				return removed;
			}
		};
	}

	/** 앱 로그인이면 세션에 저장하지 않는다 */
	public SecurityContextRepository securityContextRepository() {
		HttpSessionSecurityContextRepository session = new HttpSessionSecurityContextRepository() {

			@Override
			public void saveContext(SecurityContext context, HttpServletRequest request, HttpServletResponse response) {
				if (challenge(request) == null) {
					super.saveContext(context, request, response);
				}
			}
		};
		return new DelegatingSecurityContextRepository(new RequestAttributeSecurityContextRepository(), session);
	}

	public AuthenticationSuccessHandler successHandler(AuthenticationSuccessHandler web) {
		return (request, response, authentication) -> {
			String challenge = challenge(request);
			if (challenge == null) {
				web.onAuthenticationSuccess(request, response, authentication);
				return;
			}
			LoginMember member = (LoginMember) authentication.getPrincipal();
			String code = codes.issue(member.memberId(), challenge);
			returnToApp(request, response, "?code=" + code);
		};
	}

	/** 취소도 여기로 온다 (카카오 error=access_denied) */
	public AuthenticationFailureHandler failureHandler(AuthenticationFailureHandler web) {
		return (request, response, exception) -> {
			if (challenge(request) == null) {
				web.onAuthenticationFailure(request, response, exception);
				return;
			}
			returnToApp(request, response, "?error=login");
		};
	}

	private void returnToApp(HttpServletRequest request, HttpServletResponse response, String query) throws IOException {
		HttpSession session = request.getSession(false);
		// 앱 로그인 때문에 생긴 빈 세션은 지운다. 웹 로그인이 들어 있는 세션은 그대로 둔다
		if (session != null
				&& session.getAttribute(HttpSessionSecurityContextRepository.SPRING_SECURITY_CONTEXT_KEY) == null) {
			session.invalidate();
		}
		response.sendRedirect(returnUrl + query);
	}

	private static String challenge(HttpServletRequest request) {
		return (String) request.getAttribute(CHALLENGE_ATTRIBUTE);
	}

}
