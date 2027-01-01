package com.bookshelf.calendar.auth.app;

import com.bookshelf.calendar.common.error.BusinessException;
import com.bookshelf.calendar.common.error.ErrorCode;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

/** 앱 로그인 마무리(코드 → 토큰)와 앱 로그아웃 (#174). 토큰은 응답 본문으로만 준다 */
@RestController
@RequiredArgsConstructor
class AppAuthController {

	record TokenRequest(@NotBlank @Size(max = 128) String code, @NotBlank @Size(max = 128) String verifier) {
	}

	record TokenResponse(String token) {
	}

	private final AppLoginCodes codes;
	private final AppTokenService appTokenService;

	/** 없는 코드, 만료, 재사용, 틀린 verifier를 구분해 알려 주지 않는다 */
	@PostMapping(AppSecurityConfig.TOKEN_PATH)
	TokenResponse token(@Valid @RequestBody TokenRequest request) {
		Long memberId = codes.consume(request.code(), request.verifier())
			.orElseThrow(() -> new BusinessException(ErrorCode.INVALID_APP_LOGIN));
		return new TokenResponse(appTokenService.issue(memberId));
	}

	/** 이 기기의 토큰만 지운다. 토큰 없이(쿠키로) 부르면 지울 것이 없어 401 */
	@PostMapping("/api/app/logout")
	ResponseEntity<Void> logout(HttpServletRequest request) {
		if (!AppTokenAuthenticationFilter.hasBearer(request)) {
			throw new BusinessException(ErrorCode.UNAUTHORIZED);
		}
		appTokenService.revoke(AppTokenAuthenticationFilter.token(request));
		return ResponseEntity.noContent().build();
	}

}
