package com.bookshelf.calendar.external.booksearch.yes24;

import com.bookshelf.calendar.external.booksearch.BookSearchClient;
import com.bookshelf.calendar.external.booksearch.BookSearchException;
import com.bookshelf.calendar.external.booksearch.BookSearchRateLimitException;
import com.bookshelf.calendar.external.booksearch.BookSearchRequestRejectedException;
import com.bookshelf.calendar.external.booksearch.BookSearchResult;
import com.bookshelf.calendar.external.booksearch.BookSearchUnavailableException;
import com.bookshelf.calendar.external.booksearch.BookSummary;
import com.bookshelf.calendar.external.booksearch.RateLimitScope;
import java.net.URI;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.time.format.DateTimeParseException;
import java.util.List;
import java.util.Objects;
import java.util.Optional;
import java.util.function.Function;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.HttpStatusCode;
import org.springframework.http.MediaType;
import org.springframework.web.client.ResourceAccessException;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClient.RequestHeadersSpec.ConvertibleClientHttpResponse;
import org.springframework.web.client.RestClientException;
import org.springframework.web.util.UriBuilder;

/**
 * YES24 Open API 상품 검색(GET /goods/itemList)과 상품 상세 단건 조회(GET /goods/itemDetail) 구현.
 * <ul>
 * <li>오류는 HTTP 상태보다 응답의 errorCode를 먼저 본다 (404 SEARCH_001·GOODS_001/002는 장애가 아니라 "없음")</li>
 * <li>모든 HTTP 요청 직전에 {@link Yes24CallGuard}로 초당 제한·일일 한도 차단을 거친다</li>
 * <li>로그에는 상태 코드·소요 시간·건수·errorCode만 남긴다. 키·검색어·itemId·응답 본문·상품 정보는 남기지 않는다</li>
 * </ul>
 * 응답 해석(readBody), errorCode 분기(toException), 항목 필터·변환(toBooks)은 검색과 상세 조회가 함께 쓴다.
 */
@Slf4j
class Yes24BookSearchClient implements BookSearchClient {

	static final int MAX_PAGE_SIZE = 100;
	private static final String API_KEY_HEADER = "X-Api-Key";
	private static final String DETAIL_URL_PREFIX = "https://www.yes24.com/product/goods/";

	private final RestClient restClient;
	private final boolean hasApiKey;
	private final Yes24CallGuard guard;

	/**
	 * 기본 한도 설정(초당 10건, 실제 시간)의 보호기를 쓴다.
	 * @param builder 요청 팩토리(타임아웃)가 설정된 빌더. 테스트에서는 MockRestServiceServer가 묶인 빌더
	 */
	Yes24BookSearchClient(RestClient.Builder builder, Yes24Properties properties) {
		this(builder, properties, Yes24CallGuard.system(Yes24LimitProperties.defaults()));
	}

	Yes24BookSearchClient(RestClient.Builder builder, Yes24Properties properties, Yes24CallGuard guard) {
		this.guard = guard;
		this.hasApiKey = properties.hasApiKey();
		if (hasApiKey) {
			builder.defaultHeader(API_KEY_HEADER, properties.apiKey());
		}
		this.restClient = builder.baseUrl(properties.baseUrl()).build();
	}

	@Override
	public BookSearchResult search(String query, int page, int pageSize) {
		validate(query, page, pageSize);
		requireApiKey();
		guard.acquire();

		long start = System.nanoTime();
		RawResponse response = execute(uriBuilder -> uriBuilder.path("/goods/itemList")
			.queryParam("query", "{query}")
			.queryParam("category", "BOOK")
			.queryParam("detail", "Y")
			.queryParam("page", "{page}")
			.queryParam("pageSize", "{pageSize}")
			.build(query, page, pageSize));
		long elapsedMillis = elapsedMillis(start);

		Yes24SearchResponse body = response.body();
		if (isSuccess(response)) {
			BookSearchResult result = toSearchResult(body.data(), page, pageSize);
			log.debug("YES24 검색 성공 status={} elapsedMs={} received={} returned={}", response.status().value(),
					elapsedMillis, sizeOf(body.data().items()), result.items().size());
			return result;
		}
		if (body != null && "SEARCH_001".equals(body.errorCode())) {
			log.debug("YES24 검색 결과 없음 status={} elapsedMs={}", response.status().value(), elapsedMillis);
			return BookSearchResult.empty(page, pageSize);
		}
		throw toException(response, elapsedMillis);
	}

	@Override
	public Optional<BookSummary> findByItemId(long itemId) {
		if (itemId < 1) {
			throw new IllegalArgumentException("itemId는 1 이상이어야 합니다.");
		}
		requireApiKey();
		guard.acquire();

		long start = System.nanoTime();
		RawResponse response = execute(uriBuilder -> uriBuilder.path("/goods/itemDetail")
			.queryParam("searchType", "ItemId")
			.queryParam("query", "{itemId}")
			.queryParam("detail", "Y")
			.build(itemId));
		long elapsedMillis = elapsedMillis(start);

		Yes24SearchResponse body = response.body();
		if (isSuccess(response)) {
			// 단건 API인데 다른 상품이 섞여 오면 잘못 표시하지 않도록 요청한 itemId와 같은 것만 쓴다
			Optional<BookSummary> book = toBooks(body.data().items()).stream()
				.filter(summary -> summary.itemId() == itemId)
				.findFirst();
			log.debug("YES24 상세 조회 성공 status={} elapsedMs={} received={} found={}", response.status().value(),
					elapsedMillis, sizeOf(body.data().items()), book.isPresent());
			return book;
		}
		if (body != null && ("GOODS_001".equals(body.errorCode()) || "GOODS_002".equals(body.errorCode()))) {
			log.debug("YES24 상세 조회 상품 없음 status={} errorCode={} elapsedMs={}", response.status().value(),
					body.errorCode(), elapsedMillis);
			return Optional.empty();
		}
		throw toException(response, elapsedMillis);
	}

	private static void validate(String query, int page, int pageSize) {
		if (query == null || query.isBlank()) {
			throw new IllegalArgumentException("검색어가 비어 있습니다.");
		}
		if (page < 1) {
			throw new IllegalArgumentException("page는 1 이상이어야 합니다.");
		}
		if (pageSize < 1 || pageSize > MAX_PAGE_SIZE) {
			throw new IllegalArgumentException("pageSize는 1~" + MAX_PAGE_SIZE + " 범위여야 합니다.");
		}
	}

	private void requireApiKey() {
		if (!hasApiKey) {
			log.error("YES24 API 키가 설정되지 않아 호출하지 않음");
			throw new BookSearchRequestRejectedException(null);
		}
	}

	/**
	 * 요청을 보내고 상태 코드와 본문을 함께 읽는다. 상태 코드만으로 예외를 던지면 404 SEARCH_001(결과 없음)을 구분할 수 없어서
	 * retrieve() 대신 exchange()를 쓴다.
	 * 검색어 등 값은 URI 변수로 넘겨 값 전체를 엄격하게 인코딩한다 (한글 → UTF-8 %XX, '+' → %2B, '&' → %26).
	 */
	private RawResponse execute(Function<UriBuilder, URI> uri) {
		try {
			return restClient.get()
				.uri(uri)
				.accept(MediaType.APPLICATION_JSON)
				.exchange((request, response) -> new RawResponse(response.getStatusCode(), readBody(response)));
		}
		catch (ResourceAccessException e) {
			// 연결 실패·타임아웃. 원인 메시지에는 요청 URL(검색어)이 있어 클래스명만 남긴다
			log.warn("YES24 연결 실패 cause={}", rootCauseName(e));
			throw new BookSearchUnavailableException();
		}
		catch (RestClientException e) {
			log.warn("YES24 호출 실패 cause={}", rootCauseName(e));
			throw new BookSearchUnavailableException();
		}
	}

	/** JSON이 아니거나(HTML 503 등) 해석할 수 없는 본문은 null. 본문 내용은 로그에 남기지 않는다 */
	private static Yes24SearchResponse readBody(ConvertibleClientHttpResponse response) {
		try {
			return response.bodyTo(Yes24SearchResponse.class);
		}
		catch (RuntimeException e) {
			log.debug("YES24 응답 본문을 해석하지 못함 cause={}", e.getClass().getName());
			return null;
		}
	}

	private static boolean isSuccess(RawResponse response) {
		Yes24SearchResponse body = response.body();
		return response.status().is2xxSuccessful() && body != null && Boolean.TRUE.equals(body.success())
				&& body.data() != null;
	}

	/** errorCode 우선, 모르는 코드거나 본문이 없으면 HTTP 상태로 분기 */
	private BookSearchException toException(RawResponse response, long elapsedMillis) {
		HttpStatusCode status = response.status();
		String errorCode = (response.body() == null) ? null : response.body().errorCode();
		BookSearchException exception = mapErrorCode(errorCode);
		if (exception == null) {
			exception = mapStatus(status, errorCode);
		}
		if (exception instanceof BookSearchRateLimitException rateLimit) {
			guard.onRateLimited(rateLimit.getScope());
		}
		if (exception instanceof BookSearchRequestRejectedException) {
			log.error("YES24 요청 거부 status={} errorCode={} elapsedMs={}", status.value(), errorCode, elapsedMillis);
		}
		else {
			log.warn("YES24 호출 실패 status={} errorCode={} elapsedMs={} exception={}", status.value(), errorCode,
					elapsedMillis, exception.getClass().getSimpleName());
		}
		return exception;
	}

	private static BookSearchException mapErrorCode(String errorCode) {
		if (errorCode == null) {
			return null;
		}
		if (errorCode.equals("RATE_001")) {
			return new BookSearchRateLimitException(RateLimitScope.PER_SECOND);
		}
		if (errorCode.equals("RATE_002")) {
			return new BookSearchRateLimitException(RateLimitScope.DAILY);
		}
		if (errorCode.startsWith("AUTH_") || errorCode.startsWith("PARAM_")) {
			return new BookSearchRequestRejectedException(errorCode);
		}
		if (errorCode.equals("SEARCH_002") || errorCode.equals("INTERNAL_ERROR")
				|| errorCode.startsWith("UPSTREAM_")) {
			return new BookSearchUnavailableException();
		}
		return null;
	}

	private static BookSearchException mapStatus(HttpStatusCode status, String errorCode) {
		if (status.value() == 429) {
			return new BookSearchRateLimitException(RateLimitScope.UNKNOWN);
		}
		if (status.is4xxClientError()) {
			return new BookSearchRequestRejectedException(errorCode);
		}
		// 5xx, 또는 2xx인데 성공 구조가 아님
		return new BookSearchUnavailableException();
	}

	private static BookSearchResult toSearchResult(Yes24SearchResponse.Data data, int page, int pageSize) {
		List<BookSummary> items = toBooks(data.items());
		int currentPage = (data.currentPage() != null) ? data.currentPage() : page;
		int totalCount = (data.totalCount() != null) ? data.totalCount() : 0;
		return new BookSearchResult(items, currentPage, pageSize, totalCount);
	}

	/** itemId가 있고 ISBN13이 978/979인 항목만 BookSummary로 바꾼다 */
	private static List<BookSummary> toBooks(List<Yes24SearchResponse.Item> items) {
		if (items == null) {
			return List.of();
		}
		return items.stream()
			.filter(Objects::nonNull)
			.filter(item -> item.itemId() != null && isBookIsbn(item.isbn13()))
			.map(Yes24BookSearchClient::toSummary)
			.toList();
	}

	/** 978/979로 시작하는 13자리만 도서로 본다 (880 등은 달력·굿즈) */
	private static boolean isBookIsbn(String isbn13) {
		return isbn13 != null && isbn13.matches("97[89]\\d{10}");
	}

	private static BookSummary toSummary(Yes24SearchResponse.Item item) {
		return new BookSummary(item.itemId(), item.isbn13(), blankToNull(item.title()), blankToNull(item.subTitle()),
				blankToNull(item.author()), blankToNull(item.publisher()), parseDate(item.publishDate()), item.pages(),
				item.width(), item.length(), item.height(), blankToNull(item.goodsSortNm()), blankToNull(item.cover()),
				blankToNull(item.sideCover()), DETAIL_URL_PREFIX + item.itemId());
	}

	/** "20260101" 형식. 형식이 다르면 null */
	private static LocalDate parseDate(String value) {
		if (value == null || value.isBlank()) {
			return null;
		}
		try {
			return LocalDate.parse(value, DateTimeFormatter.BASIC_ISO_DATE);
		}
		catch (DateTimeParseException e) {
			return null;
		}
	}

	private static String blankToNull(String value) {
		return (value == null || value.isBlank()) ? null : value;
	}

	private static int sizeOf(List<?> list) {
		return (list == null) ? 0 : list.size();
	}

	private static long elapsedMillis(long startNanos) {
		return (System.nanoTime() - startNanos) / 1_000_000;
	}

	private static String rootCauseName(Throwable throwable) {
		Throwable cause = throwable;
		while (cause.getCause() != null && cause.getCause() != cause) {
			cause = cause.getCause();
		}
		return cause.getClass().getName();
	}

	private record RawResponse(HttpStatusCode status, Yes24SearchResponse body) {
	}

}
