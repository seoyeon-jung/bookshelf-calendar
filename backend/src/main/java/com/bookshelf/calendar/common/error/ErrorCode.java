package com.bookshelf.calendar.common.error;

import lombok.Getter;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;

/**
 * API 오류 응답의 코드 목록. 프론트는 status가 아니라 code로 분기한다.
 */
@Getter
@RequiredArgsConstructor
public enum ErrorCode {

	UNAUTHORIZED(HttpStatus.UNAUTHORIZED, "UNAUTHORIZED", "로그인이 필요합니다."),
	ACCESS_DENIED(HttpStatus.FORBIDDEN, "ACCESS_DENIED", "접근 권한이 없습니다."),
	/** CSRF 토큰이 없거나 맞지 않음. 권한 부족(ACCESS_DENIED)과 달리 새로고침(토큰 재발급) 후 재시도로 풀린다 */
	INVALID_CSRF_TOKEN(HttpStatus.FORBIDDEN, "INVALID_CSRF_TOKEN", "요청이 만료되었습니다. 새로고침 후 다시 시도해 주세요."),
	/** 앱 로그인 코드가 없거나 만료·재사용됐거나 verifier가 틀림 (#174). 어느 것인지는 알리지 않는다 */
	INVALID_APP_LOGIN(HttpStatus.BAD_REQUEST, "INVALID_APP_LOGIN", "로그인하지 못했습니다. 다시 시도해 주세요."),
	/** 파라미터 누락·형식 오류·범위 밖 값. 어떤 값이 틀렸는지는 응답에 넣지 않는다 */
	INVALID_REQUEST(HttpStatus.BAD_REQUEST, "INVALID_REQUEST", "요청 값이 올바르지 않습니다."),
	NOT_FOUND(HttpStatus.NOT_FOUND, "NOT_FOUND", "요청한 리소스를 찾을 수 없습니다."),
	METHOD_NOT_ALLOWED(HttpStatus.METHOD_NOT_ALLOWED, "METHOD_NOT_ALLOWED", "지원하지 않는 요청 방식입니다."),
	/** 외부 도서 API에 없는 상품이거나 일반 도서(ISBN 978/979)가 아님 (판매 중지·굿즈 등) */
	BOOK_NOT_FOUND(HttpStatus.NOT_FOUND, "BOOK_NOT_FOUND", "도서 정보를 찾을 수 없습니다."),
	/** 같은 사용자가 같은 책을 이미 서재에 담음 (UNIQUE(user_id, book_id)) */
	ALREADY_IN_SHELF(HttpStatus.CONFLICT, "ALREADY_IN_SHELF", "이미 서재에 있는 책입니다."),
	/** 기획서 4.2에서 허용하지 않는 상태 전이 (같은 상태로의 전이, 재독, WISH로 되돌리기 등) */
	INVALID_STATUS_TRANSITION(HttpStatus.CONFLICT, "INVALID_STATUS_TRANSITION", "지금 상태에서는 바꿀 수 없는 상태입니다."),
	/** 동시에 읽는 책(READING)이 이미 10권 (기획서 4.3). 담기·상태 변경 두 경로 모두 */
	READING_LIMIT_EXCEEDED(HttpStatus.CONFLICT, "READING_LIMIT_EXCEEDED", "지금 10권을 읽고 있어요. 한 권을 잠시 멈춤으로 바꿔주세요"),
	/** 하루 기록은 READING·PAUSED 책에만 (기획서 4.4). WISH·DONE은 거절 */
	INVALID_LOG_STATUS(HttpStatus.CONFLICT, "INVALID_LOG_STATUS", "읽는 중이거나 잠시 멈춘 책에만 기록할 수 있어요."),
	/** 같은 회독·같은 날 기록이 이미 있음 (UNIQUE(cycle_id, read_date)). 합치지 않고 PATCH로 고친다 */
	LOG_ALREADY_EXISTS(HttpStatus.CONFLICT, "LOG_ALREADY_EXISTS", "이 날짜에는 이미 기록이 있어요. 기존 기록을 수정해 주세요."),
	/** 기록 날짜가 오늘(KST) 이후 */
	FUTURE_READ_DATE(HttpStatus.BAD_REQUEST, "FUTURE_READ_DATE", "오늘 이후 날짜에는 기록할 수 없어요."),
	/** 회독 2 이상에서 기록 날짜가 이전 회독 완독일보다 앞섬 (회독 기간이 겹치지 않게) */
	READ_DATE_BEFORE_PREVIOUS_CYCLE(HttpStatus.BAD_REQUEST, "READ_DATE_BEFORE_PREVIOUS_CYCLE", "이전 회독을 마친 날보다 앞선 날짜에는 기록할 수 없어요."),
	/** 기록하면서 완독(#94): 완독일(기록 날짜)이 같은 회독의 마지막 기록보다 앞섬. 완독 뒤에 기록이 남지 않게 */
	FINISH_BEFORE_LAST_LOG(HttpStatus.CONFLICT, "FINISH_BEFORE_LAST_LOG", "이 회독의 마지막 기록보다 앞선 날에는 완독할 수 없어요."),
	/** 완독한 날 고치기·완독한 책에 읽은 날 추가(#159)인데 그 회독이 아직 끝나지 않음 */
	CYCLE_NOT_FINISHED(HttpStatus.CONFLICT, "CYCLE_NOT_FINISHED", "완독한 책에서만 할 수 있어요."),
	/** 끝난 회독의 기록 날짜가 완독 시점보다 늦음 (#159). 완독 뒤에 기록이 남지 않게 */
	READ_DATE_AFTER_FINISH(HttpStatus.CONFLICT, "READ_DATE_AFTER_FINISH", "완독한 날보다 늦은 날짜에는 기록할 수 없어요."),
	/** 고친 날짜가 앞뒤 회독과 순서가 뒤바뀜 (#159) */
	CYCLE_ORDER_CONFLICT(HttpStatus.CONFLICT, "CYCLE_ORDER_CONFLICT", "앞뒤 회독과 날짜 순서가 맞지 않아요."),
	/** 외부 도서 API 호출 한도 초과. 사용자 잘못이 아니라 서버 쪽 예산 소진이라 429가 아니라 503 */
	BOOK_SEARCH_RATE_LIMITED(HttpStatus.SERVICE_UNAVAILABLE, "BOOK_SEARCH_RATE_LIMITED", "도서 검색이 잠시 많습니다. 잠시 후 다시 시도해 주세요."),
	/** 외부 도서 API 장애 (타임아웃·연결 실패·5xx) */
	BOOK_SEARCH_UNAVAILABLE(HttpStatus.SERVICE_UNAVAILABLE, "BOOK_SEARCH_UNAVAILABLE", "도서 정보를 잠시 불러올 수 없습니다."),
	/** 서버 내부 오류 (설정 오류 포함). 내부 원인은 응답에 넣지 않는다 */
	INTERNAL_ERROR(HttpStatus.INTERNAL_SERVER_ERROR, "INTERNAL_ERROR", "일시적인 오류가 발생했습니다.");

	private final HttpStatus status;
	private final String code;
	private final String message;

}
