package com.bookshelf.calendar.api.me;

import com.bookshelf.calendar.auth.LoginMember;
import com.bookshelf.calendar.domain.userbook.UserBookService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

/**
 * 내 서재. 사용자는 세션의 LoginMember로만 정한다 (요청의 userId를 받지 않는다).
 */
@RestController
@RequiredArgsConstructor
public class MyBookController {

	private final UserBookService userBookService;

	@PostMapping("/api/me/books")
	public ResponseEntity<AddBookResponse> add(@AuthenticationPrincipal LoginMember loginMember,
			@Valid @RequestBody AddBookRequest request) {
		UserBookService.Added added = userBookService.addYes24Book(loginMember.memberId(), request.itemId(),
				request.resolvedStatus());
		return ResponseEntity.status(HttpStatus.CREATED).body(AddBookResponse.from(added));
	}

}
