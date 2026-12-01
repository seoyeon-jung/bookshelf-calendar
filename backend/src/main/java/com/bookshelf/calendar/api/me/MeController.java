package com.bookshelf.calendar.api.me;

import com.bookshelf.calendar.auth.LoginMember;
import com.bookshelf.calendar.common.error.ErrorCode;
import com.bookshelf.calendar.common.error.ErrorResponse;
import com.bookshelf.calendar.domain.member.MemberService;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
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

}
