package com.bookshelf.calendar.external.booksearch.yes24;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.hamcrest.Matchers.startsWith;
import static org.springframework.test.web.client.ExpectedCount.manyTimes;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.header;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.method;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withStatus;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withTooManyRequests;

import com.bookshelf.calendar.external.booksearch.BookSearchClient;
import com.bookshelf.calendar.external.booksearch.BookSearchRateLimitException;
import com.bookshelf.calendar.external.booksearch.BookSearchRequestRejectedException;
import com.bookshelf.calendar.external.booksearch.BookSearchUnavailableException;
import com.bookshelf.calendar.external.booksearch.BookSummary;
import com.bookshelf.calendar.external.booksearch.RateLimitScope;
import com.bookshelf.calendar.support.FakeTime;
import com.bookshelf.calendar.support.RateWindows;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import java.util.concurrent.CopyOnWriteArrayList;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestClient;

/**
 * YES24 상품 상세(단건) 조회와 호출 보호기 연동. 실제 YES24는 호출하지 않는다.
 * 성공 응답은 src/test/resources/yes24/yes24-detail-sample.json(검색 샘플과 같은 모양, 가짜 값),
 * 실패 응답은 YES24 문서의 실패 구조를 인라인으로.
 */
class Yes24ItemDetailTest {

	private static final String BASE_URL = Yes24TestClients.BASE_URL;
	private static final long ITEM_ID = 900000301L;
	/** 2026-12-01 14:00 KST */
	private static final Instant AFTERNOON_KST = Instant.parse("2026-12-01T05:00:00Z");

	private final FakeTime time = new FakeTime(AFTERNOON_KST);
	private MockRestServiceServer server;

	private BookSearchClient client() {
		RestClient.Builder builder = RestClient.builder();
		server = MockRestServiceServer.bindTo(builder).build();
		return Yes24TestClients.create(builder, time);
	}

	private static String detailUrl(long itemId) {
		return BASE_URL + "/goods/itemDetail?searchType=ItemId&query=" + itemId + "&detail=Y";
	}

	private static String sample() {
		try (InputStream in = Yes24ItemDetailTest.class.getResourceAsStream("/yes24/yes24-detail-sample.json")) {
			return new String(in.readAllBytes(), StandardCharsets.UTF_8);
		}
		catch (IOException e) {
			throw new IllegalStateException(e);
		}
	}

	private static String failure(String errorCode) {
		return "{\"success\":false,\"errorCode\":\"" + errorCode + "\",\"message\":\"오류\",\"data\":null}";
	}

	private static String successWithItems(String itemsJson) {
		return "{\"success\":true,\"message\":\"성공\",\"data\":{\"items\":" + itemsJson
				+ ",\"currentPage\":1,\"pageSize\":1,\"totalCount\":1},\"errorCode\":null}";
	}

	@Test
	void 상세_조회는_searchType_ItemId와_detail_Y로_요청하고_X_Api_Key를_보낸다() {
		BookSearchClient client = client();
		server.expect(requestTo(detailUrl(ITEM_ID)))
			.andExpect(method(HttpMethod.GET))
			.andExpect(header("X-Api-Key", Yes24TestClients.TEST_KEY))
			.andRespond(withSuccess(sample(), MediaType.APPLICATION_JSON));

		client.findByItemId(ITEM_ID);

		server.verify();
	}

	@Test
	void 샘플_응답을_내부_DTO로_변환한다() {
		BookSearchClient client = client();
		server.expect(requestTo(detailUrl(ITEM_ID)))
			.andRespond(withSuccess(sample(), MediaType.APPLICATION_JSON));

		BookSummary book = client.findByItemId(ITEM_ID).orElseThrow();

		assertThat(book.itemId()).isEqualTo(ITEM_ID);
		assertThat(book.isbn13()).isEqualTo("9780000003010");
		assertThat(book.title()).isEqualTo("샘플 도서 301");
		assertThat(book.subTitle()).isEqualTo("샘플 부제 301");
		assertThat(book.author()).isEqualTo("테스트 저자 301 저");
		assertThat(book.publisher()).isEqualTo("테스트출판사");
		assertThat(book.publishDate()).isEqualTo(LocalDate.of(2025, 3, 15));
		assertThat(book.pages()).isEqualTo(320);
		assertThat(book.width()).isEqualTo(140);
		assertThat(book.length()).isEqualTo(210);
		assertThat(book.height()).isEqualTo(22);
		assertThat(book.coverUrl()).isEqualTo("https://image.yes24.com/goods/900000301/L");
		assertThat(book.spineUrl()).isEqualTo("https://image.yes24.com/goods/900000301/SIDE/L");
		assertThat(book.detailUrl()).isEqualTo("https://www.yes24.com/product/goods/900000301");
	}

	@Test
	void GOODS_001_상세_없음은_empty다() {
		BookSearchClient client = client();
		server.expect(requestTo(detailUrl(ITEM_ID)))
			.andRespond(withStatus(HttpStatus.NOT_FOUND).contentType(MediaType.APPLICATION_JSON)
				.body(failure("GOODS_001")));

		assertThat(client.findByItemId(ITEM_ID)).isEmpty();
	}

	@Test
	void GOODS_002도_empty다() {
		BookSearchClient client = client();
		server.expect(requestTo(detailUrl(ITEM_ID)))
			.andRespond(withStatus(HttpStatus.NOT_FOUND).contentType(MediaType.APPLICATION_JSON)
				.body(failure("GOODS_002")));

		assertThat(client.findByItemId(ITEM_ID)).isEmpty();
	}

	@Test
	void ISBN13이_978_979가_아닌_상품은_empty다() {
		BookSearchClient client = client();
		String goods = sample().replace("\"isbn13\":\"9780000003010\"", "\"isbn13\":\"8800000003012\"");
		assertThat(goods).contains("8800000003012");
		server.expect(requestTo(detailUrl(ITEM_ID))).andRespond(withSuccess(goods, MediaType.APPLICATION_JSON));

		assertThat(client.findByItemId(ITEM_ID)).isEmpty();
	}

	@Test
	void items가_비어_있으면_empty다() {
		BookSearchClient client = client();
		server.expect(requestTo(detailUrl(ITEM_ID)))
			.andRespond(withSuccess(successWithItems("[]"), MediaType.APPLICATION_JSON));

		assertThat(client.findByItemId(ITEM_ID)).isEmpty();
	}

	@Test
	void 요청한_itemId와_다른_상품만_오면_empty다() {
		BookSearchClient client = client();
		server.expect(requestTo(detailUrl(123L)))
			.andRespond(withSuccess(sample(), MediaType.APPLICATION_JSON));

		assertThat(client.findByItemId(123L)).isEmpty();
	}

	@Test
	void 여러_상품이_오면_요청한_itemId와_같은_것을_쓴다() {
		BookSearchClient client = client();
		String other = "{\"itemId\":111,\"isbn13\":\"9780000000111\",\"title\":\"다른 책\"}";
		String mine = "{\"itemId\":" + ITEM_ID + ",\"isbn13\":\"9780000003010\",\"title\":\"샘플 도서 301\"}";
		server.expect(requestTo(detailUrl(ITEM_ID)))
			.andRespond(withSuccess(successWithItems("[" + other + "," + mine + "]"), MediaType.APPLICATION_JSON));

		Optional<BookSummary> book = client.findByItemId(ITEM_ID);

		assertThat(book).map(BookSummary::title).contains("샘플 도서 301");
	}

	@Test
	void itemId가_1보다_작으면_요청하지_않고_거부한다() {
		BookSearchClient client = client();

		assertThatThrownBy(() -> client.findByItemId(0)).isInstanceOf(IllegalArgumentException.class);
		assertThatThrownBy(() -> client.findByItemId(-1)).isInstanceOf(IllegalArgumentException.class);
		server.verify();
	}

	@Test
	void AUTH_오류는_요청_거부_예외다() {
		BookSearchClient client = client();
		server.expect(requestTo(detailUrl(ITEM_ID)))
			.andRespond(withStatus(HttpStatus.UNAUTHORIZED).contentType(MediaType.APPLICATION_JSON)
				.body(failure("AUTH_001")));

		assertThatThrownBy(() -> client.findByItemId(ITEM_ID))
			.isInstanceOf(BookSearchRequestRejectedException.class);
	}

	@Test
	void 서버_5xx는_장애_예외다() {
		BookSearchClient client = client();
		server.expect(requestTo(detailUrl(ITEM_ID)))
			.andRespond(withStatus(HttpStatus.BAD_GATEWAY).contentType(MediaType.APPLICATION_JSON)
				.body(failure("UPSTREAM_UNAVAILABLE")));

		assertThatThrownBy(() -> client.findByItemId(ITEM_ID)).isInstanceOf(BookSearchUnavailableException.class);
	}

	// --- 호출 보호기 연동 ---

	@Test
	void RATE_002_이후에는_상세_조회와_검색_모두_HTTP_요청_없이_DAILY_한도_예외다() {
		BookSearchClient client = client();
		server.expect(requestTo(detailUrl(ITEM_ID)))
			.andRespond(withTooManyRequests().contentType(MediaType.APPLICATION_JSON).body(failure("RATE_002")));

		assertThatThrownBy(() -> client.findByItemId(ITEM_ID))
			.isInstanceOfSatisfying(BookSearchRateLimitException.class,
					e -> assertThat(e.getScope()).isEqualTo(RateLimitScope.DAILY));
		// 아래 두 호출은 예상 요청이 없으므로, HTTP가 나가면 MockRestServiceServer가 AssertionError를 낸다
		assertThatThrownBy(() -> client.findByItemId(999L))
			.isInstanceOfSatisfying(BookSearchRateLimitException.class,
					e -> assertThat(e.getScope()).isEqualTo(RateLimitScope.DAILY));
		assertThatThrownBy(() -> client.search("데미안", 1, 20))
			.isInstanceOfSatisfying(BookSearchRateLimitException.class,
					e -> assertThat(e.getScope()).isEqualTo(RateLimitScope.DAILY));
		server.verify();
	}

	@Test
	void KST_자정이_지나면_다시_호출한다() {
		BookSearchClient client = client();
		server.expect(requestTo(detailUrl(ITEM_ID)))
			.andRespond(withTooManyRequests().contentType(MediaType.APPLICATION_JSON).body(failure("RATE_002")));
		server.expect(requestTo(detailUrl(ITEM_ID)))
			.andRespond(withSuccess(sample(), MediaType.APPLICATION_JSON));
		assertThatThrownBy(() -> client.findByItemId(ITEM_ID)).isInstanceOf(BookSearchRateLimitException.class);

		time.advance(Duration.ofHours(10));

		assertThat(client.findByItemId(ITEM_ID)).isPresent();
		server.verify();
	}

	@Test
	void 연속_30건_상세_조회는_1초_구간마다_HTTP_요청이_10건_이하다() {
		BookSearchClient client = client();
		List<Long> requestedAt = new CopyOnWriteArrayList<>();
		server.expect(manyTimes(), requestTo(startsWith(BASE_URL + "/goods/itemDetail"))).andRespond(request -> {
			requestedAt.add(time.nanoTime());
			return withSuccess(sample(), MediaType.APPLICATION_JSON).createResponse(request);
		});

		for (long id = 1; id <= 30; id++) {
			client.findByItemId(id);
		}

		assertThat(requestedAt).hasSize(30);
		assertThat(RateWindows.maxCallsInAnyWindow(requestedAt, Duration.ofSeconds(1))).isLessThanOrEqualTo(10);
	}

}
