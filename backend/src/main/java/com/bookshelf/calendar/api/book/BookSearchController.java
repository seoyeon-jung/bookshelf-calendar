package com.bookshelf.calendar.api.book;

import com.bookshelf.calendar.domain.book.search.BookSearchService;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * 도서 검색. 로그인 사용자만 (SecurityConfig의 anyRequest().authenticated()). 공개하면 누구나 외부 API 일일 한도를 소진할 수 있다.
 * 파라미터 제약은 Spring MVC의 내장 메서드 검증이 처리한다 (클래스에 @Validated를 붙이지 않음 → 위반 시
 * HandlerMethodValidationException → 전역 핸들러가 400).
 */
@RestController
@RequiredArgsConstructor
public class BookSearchController {

	static final int MAX_QUERY_LENGTH = 100;
	static final int MAX_PAGE = 100;
	static final int MAX_SIZE = 50;

	private final BookSearchService bookSearchService;

	@GetMapping("/api/books/search")
	public BookSearchResponse search(
			@RequestParam @NotBlank @Size(max = MAX_QUERY_LENGTH) String query,
			@RequestParam(defaultValue = "1") @Min(1) @Max(MAX_PAGE) int page,
			@RequestParam(defaultValue = "20") @Min(1) @Max(MAX_SIZE) int size) {
		return BookSearchResponse.from(bookSearchService.search(query, page, size), page, size);
	}

}
