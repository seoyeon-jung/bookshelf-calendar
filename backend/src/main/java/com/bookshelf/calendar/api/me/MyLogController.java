package com.bookshelf.calendar.api.me;

import com.bookshelf.calendar.auth.LoginMember;
import com.bookshelf.calendar.domain.reading.ReadingLogService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

/**
 * 내 하루 기록 (기획서 4.4, #27). 사용자는 세션의 LoginMember로만 정한다. 없는 id와 남의 id는 모두 404.
 */
@RestController
@RequiredArgsConstructor
public class MyLogController {

	private final ReadingLogService readingLogService;

	/** 기록하기. 그 책의 현재 회독에 붙는다 */
	@PostMapping("/api/me/logs")
	public ResponseEntity<LogResponse> create(@AuthenticationPrincipal LoginMember loginMember,
			@Valid @RequestBody CreateLogRequest request) {
		ReadingLogService.Saved saved = readingLogService.create(loginMember.memberId(), request.userBookId(),
				request.readDate(), request.content(), request.finishedOrFalse());
		return ResponseEntity.status(HttpStatus.CREATED).body(LogResponse.from(saved));
	}

	/** 쪽수·메모 수정 (전체 교체) + 읽은 날짜 옮기기 (#159, 보냈을 때만). 책은 바꾸지 않는다 */
	@PatchMapping("/api/me/logs/{logId}")
	public LogResponse update(@AuthenticationPrincipal LoginMember loginMember, @PathVariable Long logId,
			@Valid @RequestBody UpdateLogRequest request) {
		return LogResponse.from(readingLogService.update(loginMember.memberId(), logId,
				request.readDate(), request.content()));
	}

	@DeleteMapping("/api/me/logs/{logId}")
	public ResponseEntity<Void> delete(@AuthenticationPrincipal LoginMember loginMember, @PathVariable Long logId) {
		readingLogService.delete(loginMember.memberId(), logId);
		return ResponseEntity.noContent().build();
	}

}
