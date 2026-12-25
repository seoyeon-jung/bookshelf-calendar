package com.bookshelf.calendar.api.me;

import com.bookshelf.calendar.auth.LoginMember;
import com.bookshelf.calendar.common.error.ErrorCode;
import com.bookshelf.calendar.common.error.ErrorResponse;
import com.bookshelf.calendar.domain.member.MemberService;
import com.bookshelf.calendar.domain.member.MemberWithdrawService;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.web.authentication.logout.CookieClearingLogoutHandler;
import org.springframework.security.web.authentication.logout.SecurityContextLogoutHandler;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequiredArgsConstructor
public class MeController {

	private final MemberService memberService;
	private final MemberWithdrawService memberWithdrawService;

	/**
	 * 로그인 사용자 정보. 사용자 식별은 세션의 LoginMember로만 하고 요청 파라미터의 userId는 받지 않는다.
	 * 세션은 살아 있는데 Member가 없으면(예: DB에서 지워짐) 로그인이 필요한 상태로 보고 401.
	 */
	@GetMapping("/api/me")
	public ResponseEntity<?> me(@AuthenticationPrincipal LoginMember loginMember) {
		return memberService.findById(loginMember.memberId())
			.<ResponseEntity<?>>map(member -> ResponseEntity.ok(MeResponse.from(member)))
			.orElseGet(() -> ErrorResponse.toResponseEntity(ErrorCode.UNAUTHORIZED));
	}

	/** 닉네임 변경 (#111). 바꿀 대상은 세션의 사용자뿐이다. Member가 없으면 GET과 같이 401 */
	@PatchMapping("/api/me")
	public ResponseEntity<?> update(@AuthenticationPrincipal LoginMember loginMember,
			@Valid @RequestBody UpdateMeRequest request) {
		return memberService.changeNickname(loginMember.memberId(), request.nickname())
			.<ResponseEntity<?>>map(member -> ResponseEntity.ok(MeResponse.from(member)))
			.orElseGet(() -> ErrorResponse.toResponseEntity(ErrorCode.UNAUTHORIZED));
	}

	/** 서재 디자인 변경 (#146). 바꿀 대상은 세션의 사용자뿐이다. Member가 없으면 GET과 같이 401 */
	@PatchMapping("/api/me/shelf-theme")
	public ResponseEntity<?> updateShelfTheme(@AuthenticationPrincipal LoginMember loginMember,
			@Valid @RequestBody UpdateShelfThemeRequest request) {
		return memberService.changeShelfTheme(loginMember.memberId(), request.shelfTheme())
			.<ResponseEntity<?>>map(member -> ResponseEntity.ok(MeResponse.from(member)))
			.orElseGet(() -> ErrorResponse.toResponseEntity(ErrorCode.UNAUTHORIZED));
	}

	/** 프로필 캐릭터 변경 (#146). 바꿀 대상은 세션의 사용자뿐이다. Member가 없으면 GET과 같이 401 */
	@PatchMapping("/api/me/avatar")
	public ResponseEntity<?> updateAvatar(@AuthenticationPrincipal LoginMember loginMember,
			@Valid @RequestBody UpdateAvatarRequest request) {
		return memberService.changeAvatar(loginMember.memberId(), request.avatar())
			.<ResponseEntity<?>>map(member -> ResponseEntity.ok(MeResponse.from(member)))
			.orElseGet(() -> ErrorResponse.toResponseEntity(ErrorCode.UNAUTHORIZED));
	}

	/**
	 * 회원 탈퇴 (#124). 지울 대상은 세션의 사용자뿐이다. 성공하면 로그아웃과 같이 세션을 끝내고 세션 쿠키를 지운다.
	 * 실패하면(예외) 세션은 그대로라 다시 시도할 수 있다. 다른 기기의 세션은 회원 행이 없어 GET /api/me와 쓰기 요청이 401이 된다.
	 */
	@DeleteMapping("/api/me")
	public WithdrawResponse withdraw(@AuthenticationPrincipal LoginMember loginMember, Authentication authentication,
			HttpServletRequest request, HttpServletResponse response) {
		boolean kakaoUnlinked = memberWithdrawService.withdraw(loginMember.memberId());
		new SecurityContextLogoutHandler().logout(request, response, authentication);
		new CookieClearingLogoutHandler("JSESSIONID").logout(request, response, authentication);
		return new WithdrawResponse(kakaoUnlinked);
	}

}
