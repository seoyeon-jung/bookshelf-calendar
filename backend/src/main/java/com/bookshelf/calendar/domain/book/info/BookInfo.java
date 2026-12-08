package com.bookshelf.calendar.domain.book.info;

import com.bookshelf.calendar.external.booksearch.BookSummary;

/**
 * 책 1권의 도서 정보 조회 결과. 있으면 {@link Found}, 없으면 이유와 함께 {@link Missing}("정보 없음"으로 표시).
 * sealed라 switch 패턴 매칭에서 두 경우를 모두 다뤘는지 컴파일러가 확인한다.
 * 도서 정보는 메모리로만 전달하고 DB·파일·로그에 남기지 않는다.
 */
public sealed interface BookInfo permits BookInfo.Found, BookInfo.Missing {

	record Found(BookSummary book) implements BookInfo {
	}

	record Missing(MissingReason reason) implements BookInfo {
	}

	enum MissingReason {

		/** 상품 없음 (GOODS_001/002, 978/979가 아닌 상품) */
		NOT_FOUND,
		/** 호출 한도 초과 (초당·일일). 잠시 후 또는 다음 날 다시 보일 수 있다 */
		RATE_LIMITED,
		/** 외부 API 장애·설정 오류 */
		UNAVAILABLE,
		/** 화면 응답 대기 시간 안에 조회가 끝나지 않음. 로딩은 계속되어 다음 요청에서 보일 수 있다 */
		TIMEOUT,
		/**
		 * 캐시에 아직 없음 (#98 점진 로딩, {@link BookInfoService#findCached}). 외부 호출을 하지 않았고,
		 * 화면이 도서 정보 API로 따로 채운다
		 */
		PENDING

	}

}
