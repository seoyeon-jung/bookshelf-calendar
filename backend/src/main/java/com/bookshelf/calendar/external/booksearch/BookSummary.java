package com.bookshelf.calendar.external.booksearch;

import java.time.LocalDate;

/**
 * 화면 표시용 도서 정보. 외부 API 상품 정보이므로 메모리로만 전달하고 DB·파일·로그에 남기지 않는다
 * (DB에는 itemId, isbn13만 저장).
 * 값이 없을 수 있는 필드는 null이다. 특히 판형(width·length·height)은 비어 있을 수 있어 책등 계산 쪽에서 기본 크기로 대체한다.
 * @param width 가로 (mm로 추정)
 * @param length 세로 (mm로 추정)
 * @param height 두께 (mm로 추정)
 * @param category 상품 분류명 (예: 국내도서-소설/시/희곡)
 * @param coverUrl 표지 이미지 URL
 * @param spineUrl 책등 이미지 URL
 * @param detailUrl 상품 상세 페이지 (출처 표시 링크)
 */
public record BookSummary(
		long itemId,
		String isbn13,
		String title,
		String subTitle,
		String author,
		String publisher,
		LocalDate publishDate,
		Integer pages,
		Integer width,
		Integer length,
		Integer height,
		String category,
		String coverUrl,
		String spineUrl,
		String detailUrl) {
}
