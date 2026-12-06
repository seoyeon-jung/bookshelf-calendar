package com.bookshelf.calendar.api.me;

import com.bookshelf.calendar.domain.userbook.UserBookStatus;
import jakarta.validation.constraints.NotNull;

/**
 * 서재 상태 변경 요청. 허용 전이 여부는 서비스가 판단한다 (허용 안 되면 409).
 */
public record ChangeStatusRequest(@NotNull UserBookStatus status) {
}
