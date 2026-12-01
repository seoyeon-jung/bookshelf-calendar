package com.bookshelf.calendar.external.booksearch;

import java.util.Optional;

/**
 * 외부 도서 검색 API 경계. 서비스 코드는 이 인터페이스에만 의존한다 (구현: YES24).
 * 외부 API가 바뀌어도(알라딘 종료 → YES24 전환처럼) 구현체만 교체하면 된다.
 * 반환하는 도서 정보는 메모리로만 전달한다. DB·파일·로그에 남기지 않는다.
 */
public interface BookSearchClient {

	/**
	 * 도서를 검색한다. ISBN13이 978/979로 시작하는 도서만 돌려준다 (달력·굿즈 제외).
	 * 검색 결과가 없으면 예외가 아니라 빈 결과를 돌려준다.
	 * @param query 검색어 (공백만 있으면 안 됨)
	 * @param page 1부터 시작하는 페이지 번호
	 * @param pageSize 1~100
	 * @throws IllegalArgumentException 입력이 범위를 벗어남 (외부 호출 없이 거부)
	 * @throws BookSearchRateLimitException 호출 한도 초과
	 * @throws BookSearchRequestRejectedException 키·파라미터 문제로 거부됨 (재시도해도 소용없음)
	 * @throws BookSearchUnavailableException 타임아웃·연결 실패·외부 서버 오류 (나중에 재시도)
	 */
	BookSearchResult search(String query, int page, int pageSize);

	/**
	 * 상품 번호(itemId)로 도서 1권을 조회한다. 외부 API는 단건 조회만 지원한다.
	 * @param itemId 1 이상
	 * @return 상품이 없거나 ISBN13이 978/979가 아니면(달력·굿즈) empty
	 * @throws IllegalArgumentException itemId가 1보다 작음 (외부 호출 없이 거부)
	 * @throws BookSearchRateLimitException 호출 한도 초과 (일일 한도 차단 중이면 외부 호출 없이)
	 * @throws BookSearchRequestRejectedException 키·파라미터 문제로 거부됨
	 * @throws BookSearchUnavailableException 타임아웃·연결 실패·외부 서버 오류
	 */
	Optional<BookSummary> findByItemId(long itemId);

}
