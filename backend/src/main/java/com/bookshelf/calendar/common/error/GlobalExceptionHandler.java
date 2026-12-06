package com.bookshelf.calendar.common.error;

import com.bookshelf.calendar.external.booksearch.BookSearchRateLimitException;
import com.bookshelf.calendar.external.booksearch.BookSearchRequestRejectedException;
import com.bookshelf.calendar.external.booksearch.BookSearchUnavailableException;
import jakarta.validation.ConstraintViolationException;
import java.util.stream.Collectors;
import lombok.extern.slf4j.Slf4j;
import org.apache.tomcat.util.http.InvalidParameterException;
import org.springframework.http.HttpStatusCode;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.web.HttpRequestMethodNotSupportedException;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.MissingServletRequestParameterException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.method.annotation.HandlerMethodValidationException;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;
import org.springframework.web.servlet.resource.NoResourceFoundException;

/**
 * 컨트롤러 단계 예외를 공통 ErrorResponse JSON으로 바꾼다 (필터 단계 401/403은 SecurityErrorResponder).
 * <ul>
 * <li>응답 메시지는 ErrorCode의 고정 문구만 쓴다. 예외 메시지·입력값·외부 API 원인은 응답에 넣지 않는다</li>
 * <li>로그에 검색어 등 입력값과 상품 정보를 남기지 않는다. 400은 파라미터 이름만 DEBUG로 남긴다</li>
 * <li>IllegalArgumentException은 400으로 바꾸지 않는다: 입력은 컨트롤러 검증이 먼저 거르므로, 그 뒤의 IAE는 버그라 500이다</li>
 * <li>필터 단계에서 나는 그 밖의 예외는 여기 오지 않고 Boot 기본 /error 응답으로 나간다 (범위 밖)</li>
 * </ul>
 */
@Slf4j
@RestControllerAdvice
public class GlobalExceptionHandler {

	@ExceptionHandler({ HandlerMethodValidationException.class, MethodArgumentNotValidException.class,
			ConstraintViolationException.class, MissingServletRequestParameterException.class,
			MethodArgumentTypeMismatchException.class })
	ResponseEntity<ErrorResponse> handleInvalidRequest(Exception exception) {
		log.debug("잘못된 요청 exception={} parameters={}", exception.getClass().getSimpleName(),
				parameterNames(exception));
		return ErrorResponse.toResponseEntity(ErrorCode.INVALID_REQUEST);
	}

	/**
	 * 쿼리 파라미터를 UTF-8로 해석할 수 없음 (예: 클라이언트가 CP949 바이트로 인코딩). Tomcat이 컨트롤러 인자를 읽을 때 던진다.
	 * 클라이언트 잘못이라 400. 원인 메시지에 파라미터 이름·값이 들어 있어 예외 클래스 이름만 남긴다.
	 */
	@ExceptionHandler(InvalidParameterException.class)
	ResponseEntity<ErrorResponse> handleUndecodableParameter(InvalidParameterException exception) {
		log.debug("잘못된 요청 exception={}", exception.getClass().getSimpleName());
		return ErrorResponse.toResponseEntity(ErrorCode.INVALID_REQUEST);
	}

	/**
	 * 요청 본문을 읽을 수 없음: 깨진 JSON, 빈 본문, 없는 enum 값, 숫자 자리에 문자열 등. 클라이언트 잘못이라 400.
	 * 원인 메시지에 입력값이 들어 있어 예외 클래스 이름만 남긴다.
	 */
	@ExceptionHandler(HttpMessageNotReadableException.class)
	ResponseEntity<ErrorResponse> handleUnreadableBody(HttpMessageNotReadableException exception) {
		log.debug("잘못된 요청 exception={}", exception.getClass().getSimpleName());
		return ErrorResponse.toResponseEntity(ErrorCode.INVALID_REQUEST);
	}

	@ExceptionHandler(NoResourceFoundException.class)
	ResponseEntity<ErrorResponse> handleNotFound(NoResourceFoundException exception) {
		return ErrorResponse.toResponseEntity(ErrorCode.NOT_FOUND);
	}

	@ExceptionHandler(HttpRequestMethodNotSupportedException.class)
	ResponseEntity<ErrorResponse> handleMethodNotAllowed(HttpRequestMethodNotSupportedException exception) {
		return ErrorResponse.toResponseEntity(ErrorCode.METHOD_NOT_ALLOWED);
	}

	@ExceptionHandler(BusinessException.class)
	ResponseEntity<ErrorResponse> handleBusiness(BusinessException exception) {
		log.debug("요청 처리 실패 code={}", exception.getErrorCode().getCode());
		return ErrorResponse.toResponseEntity(exception.getErrorCode());
	}

	@ExceptionHandler(BookSearchRateLimitException.class)
	ResponseEntity<ErrorResponse> handleBookSearchRateLimited(BookSearchRateLimitException exception) {
		// 클라이언트·보호기가 이미 WARN/DEBUG를 남긴다
		log.debug("도서 검색 한도 초과 scope={}", exception.getScope());
		return ErrorResponse.toResponseEntity(ErrorCode.BOOK_SEARCH_RATE_LIMITED);
	}

	@ExceptionHandler(BookSearchUnavailableException.class)
	ResponseEntity<ErrorResponse> handleBookSearchUnavailable(BookSearchUnavailableException exception) {
		log.debug("도서 검색 외부 장애");
		return ErrorResponse.toResponseEntity(ErrorCode.BOOK_SEARCH_UNAVAILABLE);
	}

	/** 키 없음·무효, 잘못된 파라미터: 재시도로 풀리지 않는 서버 쪽 문제라 500. 원인 코드는 로그에만 */
	@ExceptionHandler(BookSearchRequestRejectedException.class)
	ResponseEntity<ErrorResponse> handleBookSearchRejected(BookSearchRequestRejectedException exception) {
		log.error("도서 검색 요청 거부 errorCode={}", exception.getErrorCode());
		return ErrorResponse.toResponseEntity(ErrorCode.INTERNAL_ERROR);
	}

	/**
	 * 그 밖의 예외. Spring MVC 표준 예외(org.springframework.web.ErrorResponse 구현: 415, 406 등)는 원래 상태 코드를
	 * 지킨다 (모두 500으로 바꾸면 클라이언트 잘못이 서버 오류로 보인다).
	 */
	@ExceptionHandler(Exception.class)
	ResponseEntity<ErrorResponse> handleUnexpected(Exception exception) {
		if (exception instanceof org.springframework.web.ErrorResponse springError) {
			HttpStatusCode status = springError.getStatusCode();
			if (status.is4xxClientError()) {
				log.debug("MVC 요청 오류 status={} exception={}", status.value(), exception.getClass().getSimpleName());
				return ResponseEntity.status(status)
					.body(new ErrorResponse(status.value(), ErrorCode.INVALID_REQUEST.getCode(),
							ErrorCode.INVALID_REQUEST.getMessage()));
			}
		}
		log.error("처리하지 못한 예외", exception);
		return ErrorResponse.toResponseEntity(ErrorCode.INTERNAL_ERROR);
	}

	/** 로그용 파라미터 이름 (값은 남기지 않는다) */
	private static String parameterNames(Exception exception) {
		if (exception instanceof MissingServletRequestParameterException missing) {
			return missing.getParameterName();
		}
		if (exception instanceof MethodArgumentTypeMismatchException mismatch) {
			return mismatch.getName();
		}
		if (exception instanceof HandlerMethodValidationException validation) {
			return validation.getParameterValidationResults()
				.stream()
				.map(result -> result.getMethodParameter().getParameterName())
				.collect(Collectors.joining(","));
		}
		if (exception instanceof MethodArgumentNotValidException notValid) {
			return notValid.getBindingResult()
				.getFieldErrors()
				.stream()
				.map(error -> error.getField())
				.collect(Collectors.joining(","));
		}
		return "";
	}

}
