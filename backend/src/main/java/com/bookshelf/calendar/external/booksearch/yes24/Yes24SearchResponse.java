package com.bookshelf.calendar.external.booksearch.yes24;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import java.util.List;

/**
 * YES24 응답 본문 (이 패키지 안에서만 사용. 서비스 코드로 새지 않는다).
 * 성공: {success:true, message, data:{items, currentPage, pageSize, totalCount}, errorCode:null}
 * 실패: {success:false, errorCode, message, data:null}
 * 필요한 필드만 선언하고 나머지(가격, 소개 등)는 무시한다.
 */
@JsonIgnoreProperties(ignoreUnknown = true)
record Yes24SearchResponse(Boolean success, String message, Data data, String errorCode) {

	@JsonIgnoreProperties(ignoreUnknown = true)
	record Data(List<Item> items, Integer currentPage, Integer pageSize, Integer totalCount) {
	}

	/** pages·width·length·height·subTitle은 detail=Y일 때만 오고, 그때도 비어 있을 수 있다 */
	@JsonIgnoreProperties(ignoreUnknown = true)
	record Item(
			Long itemId,
			String isbn13,
			String title,
			String subTitle,
			String author,
			String publisher,
			String publishDate,
			Integer pages,
			Integer width,
			Integer length,
			Integer height,
			String goodsSortNm,
			String cover,
			String sideCover) {
	}

}
