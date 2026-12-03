package com.bookshelf.calendar.api.me;

import com.bookshelf.calendar.domain.userbook.UserBookDeleteService;

/**
 * 서재 삭제 미리보기 응답 (확인창 "독서 기록 N개도 함께 삭제됩니다"용). 개수만 담는다.
 */
public record DeletePreviewResponse(long logCount, long cycleCount) {

	static DeletePreviewResponse from(UserBookDeleteService.Preview preview) {
		return new DeletePreviewResponse(preview.logCount(), preview.cycleCount());
	}

}
