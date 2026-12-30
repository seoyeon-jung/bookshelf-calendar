package com.bookshelf.calendar.api.me;

import com.bookshelf.calendar.auth.LoginMember;
import com.bookshelf.calendar.domain.reading.ReadingLogService;
import com.bookshelf.calendar.domain.userbook.FinishedDateService;
import com.bookshelf.calendar.domain.userbook.ShelfQueryService;
import com.bookshelf.calendar.domain.userbook.UserBookDeleteService;
import com.bookshelf.calendar.domain.userbook.UserBookService;
import com.bookshelf.calendar.domain.userbook.UserBookStatus;
import com.bookshelf.calendar.domain.userbook.UserBookStatusService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * 내 서재. 사용자는 세션의 LoginMember로만 정한다 (요청의 userId를 받지 않는다).
 */
@RestController
@RequiredArgsConstructor
public class MyBookController {

	private final UserBookService userBookService;
	private final ShelfQueryService shelfQueryService;
	private final UserBookStatusService userBookStatusService;
	private final UserBookDeleteService userBookDeleteService;
	private final FinishedDateService finishedDateService;
	private final ReadingLogService readingLogService;

	/** 내 서재 목록. status를 생략하면 전체, 최근 담은 순 최대 100권 */
	@GetMapping("/api/me/books")
	public MyBookListResponse list(@AuthenticationPrincipal LoginMember loginMember,
			@RequestParam(required = false) UserBookStatus status,
			@RequestParam(defaultValue = "false") boolean deferInfo) {
		return MyBookListResponse.from(shelfQueryService.findMyShelf(loginMember.memberId(), status, deferInfo));
	}

	/**
	 * 도서 정보 채우기 (#98 점진 로딩). deferInfo=true 목록에서 PENDING인 책을 화면이 10권씩 차례로 요청한다.
	 * ids는 내 서재 항목 id 1~10개 (쉼표로 구분). 남의 id·없는 id·CUSTOM 책은 결과에서 빠진다
	 */
	@GetMapping("/api/me/books/info")
	public MyBookInfoResponse info(@AuthenticationPrincipal LoginMember loginMember,
			@RequestParam List<@NotNull @Positive Long> ids) {
		return MyBookInfoResponse.from(shelfQueryService.findBookInfos(loginMember.memberId(), ids));
	}

	@PostMapping("/api/me/books")
	public ResponseEntity<AddBookResponse> add(@AuthenticationPrincipal LoginMember loginMember,
			@Valid @RequestBody AddBookRequest request) {
		UserBookService.Added added = userBookService.addYes24Book(loginMember.memberId(), request.itemId(),
				request.resolvedStatus());
		return ResponseEntity.status(HttpStatus.CREATED).body(AddBookResponse.from(added));
	}

	/**
	 * 올해 읽은 책 빠른 등록 (기획서 4.8, #37). 새로 담거나 WISH를 전환하면 모두 201 (둘 다 완독 회독이 새로 생긴다).
	 * 경로에 id가 없고 사용자는 세션으로만 정한다.
	 */
	@PostMapping("/api/me/books/quick-done")
	public ResponseEntity<QuickDoneResponse> quickDone(@AuthenticationPrincipal LoginMember loginMember,
			@Valid @RequestBody QuickDoneRequest request) {
		UserBookService.QuickDone done = userBookService.quickDone(loginMember.memberId(), request.itemId(),
				request.finishedOn());
		return ResponseEntity.status(HttpStatus.CREATED).body(QuickDoneResponse.from(done));
	}

	/** 상태 변경 (기획서 4.2). 없는 id와 남의 id는 모두 404 */
	@PatchMapping("/api/me/books/{userBookId}")
	public ChangeStatusResponse changeStatus(@AuthenticationPrincipal LoginMember loginMember,
			@PathVariable Long userBookId, @Valid @RequestBody ChangeStatusRequest request) {
		return ChangeStatusResponse
			.from(userBookStatusService.changeStatus(loginMember.memberId(), userBookId, request.status()));
	}

	/**
	 * 재독 (기획서 4.2, #20). DONE일 때만 READING으로 바꾸고 새 회독을 만든다. 없는 id와 남의 id는 모두 404.
	 * 주된 효과가 서재 항목의 상태 변경이고 회독은 따로 조회할 URL이 없어 201이 아니라 200으로 응답한다.
	 */
	@PostMapping("/api/me/books/{userBookId}/reread")
	public ChangeStatusResponse reread(@AuthenticationPrincipal LoginMember loginMember,
			@PathVariable Long userBookId) {
		return ChangeStatusResponse.from(userBookStatusService.reread(loginMember.memberId(), userBookId));
	}

	/** 완독한 날 고치기 (#159). 상태와 하루 기록은 그대로다. 없는 id와 남의 id는 모두 404 */
	@PatchMapping("/api/me/books/{userBookId}/finished")
	public ChangeFinishedResponse changeFinished(@AuthenticationPrincipal LoginMember loginMember,
			@PathVariable Long userBookId, @Valid @RequestBody ChangeFinishedRequest request) {
		return ChangeFinishedResponse.from(finishedDateService.change(loginMember.memberId(), userBookId,
				request.cycleNo(), request.finishedOn()));
	}

	/** 완독한 책에 읽은 날 추가 (#159). 상태와 완독 시점은 그대로다. 없는 id와 남의 id는 모두 404 */
	@PostMapping("/api/me/books/{userBookId}/finished-logs")
	public ResponseEntity<LogResponse> addFinishedLog(@AuthenticationPrincipal LoginMember loginMember,
			@PathVariable Long userBookId, @Valid @RequestBody AddFinishedLogRequest request) {
		ReadingLogService.Saved saved = readingLogService.addToFinished(loginMember.memberId(), userBookId,
				request.cycleNo(), request.readDate(), request.content());
		return ResponseEntity.status(HttpStatus.CREATED).body(LogResponse.from(saved));
	}

	/** 삭제 미리보기 (기획서 4.2, #28): 함께 지워질 기록·회독 수. 없는 id와 남의 id는 모두 404 */
	@GetMapping("/api/me/books/{userBookId}/delete-preview")
	public DeletePreviewResponse deletePreview(@AuthenticationPrincipal LoginMember loginMember,
			@PathVariable Long userBookId) {
		return DeletePreviewResponse.from(userBookDeleteService.preview(loginMember.memberId(), userBookId));
	}

	/** 서재에서 삭제 (하드 삭제, #28). 회독·하루 기록도 함께 지우고 book 행은 남긴다. 없는 id·남의 id·이미 지운 id는 404 */
	@DeleteMapping("/api/me/books/{userBookId}")
	public ResponseEntity<Void> delete(@AuthenticationPrincipal LoginMember loginMember,
			@PathVariable Long userBookId) {
		userBookDeleteService.delete(loginMember.memberId(), userBookId);
		return ResponseEntity.noContent().build();
	}

}
