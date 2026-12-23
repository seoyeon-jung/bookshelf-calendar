package com.bookshelf.calendar.api.me;

import com.bookshelf.calendar.auth.LoginMember;
import com.bookshelf.calendar.common.error.ErrorCode;
import com.bookshelf.calendar.common.error.ErrorResponse;
import com.bookshelf.calendar.domain.member.MemberService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequiredArgsConstructor
public class MeController {

	private final MemberService memberService;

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

}
