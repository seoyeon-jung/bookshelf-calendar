package com.bookshelf.calendar.domain.book.info;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withTooManyRequests;

import com.bookshelf.calendar.domain.book.info.BookInfo.Found;
import com.bookshelf.calendar.domain.book.info.BookInfo.Missing;
import com.bookshelf.calendar.domain.book.info.BookInfo.MissingReason;
import com.bookshelf.calendar.external.booksearch.BookSearchClient;
import com.bookshelf.calendar.external.booksearch.BookSearchRateLimitException;
import com.bookshelf.calendar.external.booksearch.BookSearchResult;
import com.bookshelf.calendar.external.booksearch.BookSearchUnavailableException;
import com.bookshelf.calendar.external.booksearch.BookSummary;
import com.bookshelf.calendar.external.booksearch.RateLimitScope;
import com.bookshelf.calendar.external.booksearch.yes24.Yes24TestClients;
import com.bookshelf.calendar.support.FakeTime;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.function.LongFunction;
import java.util.stream.LongStream;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.test.web.client.match.MockRestRequestMatchers;
import org.springframework.web.client.RestClient;

/**
 * 여러 권 도서 정보 조회: 캐시, 동시 로딩 합치기, 부분 실패, 일일 한도 이후 캐시만 사용.
 * 외부 API 대신 호출 수를 세는 가짜 BookSearchClient(또는 MockRestServiceServer + 실제 Yes24 클라이언트)를 쓴다.
 * 시간은 FakeTime(Caffeine Ticker), 동시성은 래치로 제어하고 실제 sleep·타이밍 추정에 의존하는 단언은 두지 않는다.
 */
class BookInfoServiceTest {

	private static final Duration TTL = Duration.ofHours(1);
	private static final BookInfoProperties PROPERTIES = new BookInfoProperties(TTL, 10_000, Duration.ofSeconds(4),
			100);

	private final FakeTime time = new FakeTime(Instant.parse("2026-12-01T05:00:00Z"));
	private final ExecutorService executor = Executors.newVirtualThreadPerTaskExecutor();

	@AfterEach
	void tearDown() {
		executor.shutdownNow();
	}

	private BookInfoService service(BookSearchClient client) {
		return service(client, PROPERTIES);
	}

	private BookInfoService service(BookSearchClient client, BookInfoProperties properties) {
		return new BookInfoService(client, properties, executor, time::nanoTime);
	}

	private static BookSummary book(long itemId) {
		return new BookSummary(itemId, "978000000" + String.format("%04d", itemId % 10_000), "샘플 도서 " + itemId, null,
				"테스트 저자", "테스트출판사", null, 200, 130, 200, 15, "국내도서", null, null,
				"https://www.yes24.com/product/goods/" + itemId);
	}

	/** itemId별 동작을 정하고 호출 수를 센다. gate가 있으면 열릴 때까지 응답을 붙잡는다 */
	private static final class FakeBookSearchClient implements BookSearchClient {

		private final LongFunction<Optional<BookSummary>> behavior;
		private final Map<Long, AtomicInteger> calls = new ConcurrentHashMap<>();
		private final CountDownLatch entered = new CountDownLatch(1);
		private volatile CountDownLatch gate = new CountDownLatch(0);

		FakeBookSearchClient(LongFunction<Optional<BookSummary>> behavior) {
			this.behavior = behavior;
		}

		static FakeBookSearchClient allFound() {
			return new FakeBookSearchClient(id -> Optional.of(book(id)));
		}

		@Override
		public Optional<BookSummary> findByItemId(long itemId) {
			calls.computeIfAbsent(itemId, id -> new AtomicInteger()).incrementAndGet();
			entered.countDown();
			try {
				gate.await();
			}
			catch (InterruptedException e) {
				Thread.currentThread().interrupt();
				throw new BookSearchUnavailableException();
			}
			return behavior.apply(itemId);
		}

		@Override
		public BookSearchResult search(String query, int page, int pageSize) {
			throw new UnsupportedOperationException();
		}

		int calls(long itemId) {
			AtomicInteger count = calls.get(itemId);
			return (count == null) ? 0 : count.get();
		}

		int totalCalls() {
			return calls.values().stream().mapToInt(AtomicInteger::get).sum();
		}

	}

	// --- 캐시 ---

	@Test
	void 같은_itemId를_두_번_조회하면_외부_호출은_1번이다() {
		FakeBookSearchClient client = FakeBookSearchClient.allFound();
		BookInfoService service = service(client);

		Map<Long, BookInfo> first = service.findAll(List.of(1L));
		Map<Long, BookInfo> second = service.findAll(List.of(1L));

		assertThat(client.calls(1L)).isEqualTo(1);
		assertThat(first.get(1L)).isEqualTo(new Found(book(1L)));
		assertThat(second.get(1L)).isEqualTo(new Found(book(1L)));
	}

	@Test
	void TTL_1시간이_지나면_다시_조회한다() {
		FakeBookSearchClient client = FakeBookSearchClient.allFound();
		// Caffeine은 로딩 future가 끝난 뒤 완료 콜백에서 Ticker를 읽어 쓰기 시각(만료 기준)을 기록한다.
		// 실제 executor면 이 콜백이 findAll 반환 뒤 늦게 돌 수 있고, 그사이 FakeTime을 옮기면 만료 기준이 밀린다(느린 CI에서 실패).
		// 호출 스레드에서 바로 실행하는 executor로 로딩·쓰기 시각 기록을 findAll 안에서 끝내 결정적으로 만든다
		BookInfoService service = new BookInfoService(client, PROPERTIES, Runnable::run, time::nanoTime);
		service.findAll(List.of(1L));

		time.advance(TTL.minusSeconds(1));
		service.findAll(List.of(1L));
		assertThat(client.calls(1L)).isEqualTo(1);

		time.advance(Duration.ofSeconds(1));
		service.findAll(List.of(1L));
		assertThat(client.calls(1L)).isEqualTo(2);
	}

	@Test
	void 같은_itemId_동시_요청_10개는_외부_호출_1번으로_합쳐진다() throws Exception {
		FakeBookSearchClient client = FakeBookSearchClient.allFound();
		client.gate = new CountDownLatch(1);
		BookInfoService service = service(client);
		CountDownLatch start = new CountDownLatch(1);
		CountDownLatch arrived = new CountDownLatch(10);
		List<Future<Map<Long, BookInfo>>> results = new ArrayList<>();
		try (ExecutorService callers = Executors.newFixedThreadPool(10)) {
			for (int i = 0; i < 10; i++) {
				results.add(callers.submit(() -> {
					start.await();
					arrived.countDown();
					return service.findAll(List.of(1L));
				}));
			}
			start.countDown();
			// 첫 로딩이 시작되고 10개 요청이 모두 도착할 때까지 로딩을 붙잡아 둔다.
			// 늦게 도착한 요청은 진행 중 로딩에 합류하거나 캐시에 적중하므로 어느 쪽이든 호출 수는 1이어야 한다
			assertThat(client.entered.await(5, TimeUnit.SECONDS)).isTrue();
			assertThat(arrived.await(5, TimeUnit.SECONDS)).isTrue();
			client.gate.countDown();

			for (Future<Map<Long, BookInfo>> result : results) {
				assertThat(result.get(5, TimeUnit.SECONDS).get(1L)).isEqualTo(new Found(book(1L)));
			}
		}
		assertThat(client.calls(1L)).isEqualTo(1);
	}

	// --- 입력 ---

	@Test
	void 중복_itemId는_한_번만_조회하고_입력_순서를_유지한다() {
		FakeBookSearchClient client = FakeBookSearchClient.allFound();
		BookInfoService service = service(client);

		Map<Long, BookInfo> result = service.findAll(List.of(3L, 1L, 3L, 2L));

		assertThat(result.keySet()).containsExactly(3L, 1L, 2L);
		assertThat(client.calls(3L)).isEqualTo(1);
		assertThat(client.totalCalls()).isEqualTo(3);
	}

	@Test
	void 빈_입력은_빈_결과다() {
		FakeBookSearchClient client = FakeBookSearchClient.allFound();

		assertThat(service(client).findAll(List.of())).isEmpty();
		assertThat(client.totalCalls()).isZero();
	}

	@Test
	void null이나_1보다_작은_itemId는_거부한다() {
		FakeBookSearchClient client = FakeBookSearchClient.allFound();
		BookInfoService service = service(client);

		assertThatThrownBy(() -> service.findAll(null)).isInstanceOf(IllegalArgumentException.class);
		assertThatThrownBy(() -> service.findAll(Arrays.asList(1L, null))).isInstanceOf(IllegalArgumentException.class);
		assertThatThrownBy(() -> service.findAll(List.of(0L))).isInstanceOf(IllegalArgumentException.class);
		assertThatThrownBy(() -> service.findAll(List.of(-5L))).isInstanceOf(IllegalArgumentException.class);
		assertThat(client.totalCalls()).isZero();
	}

	@Test
	void 한_번에_100권을_넘으면_거부하고_100권은_허용한다() {
		FakeBookSearchClient client = FakeBookSearchClient.allFound();
		BookInfoService service = service(client);
		List<Long> hundred = LongStream.rangeClosed(1, 100).boxed().toList();
		List<Long> hundredOne = LongStream.rangeClosed(1, 101).boxed().toList();

		assertThatThrownBy(() -> service.findAll(hundredOne)).isInstanceOf(IllegalArgumentException.class);
		assertThat(client.totalCalls()).isZero();
		assertThat(service.findAll(hundred)).hasSize(100).allSatisfy((id, info) -> assertThat(info).isInstanceOf(Found.class));
	}

	// --- 실패 시 대체 값 ---

	@Test
	void 일부_책만_실패하면_그_책만_정보_없음이고_나머지는_정상이다() {
		FakeBookSearchClient client = new FakeBookSearchClient(id -> {
			if (id == 2L) {
				throw new BookSearchUnavailableException();
			}
			if (id == 3L) {
				return Optional.empty();
			}
			if (id == 4L) {
				throw new BookSearchRateLimitException(RateLimitScope.PER_SECOND);
			}
			if (id == 5L) {
				throw new IllegalStateException("예상하지 못한 오류");
			}
			return Optional.of(book(id));
		});
		BookInfoService service = service(client);

		Map<Long, BookInfo> result = service.findAll(List.of(1L, 2L, 3L, 4L, 5L, 6L));

		assertThat(result).containsEntry(1L, new Found(book(1L)))
			.containsEntry(2L, new Missing(MissingReason.UNAVAILABLE))
			.containsEntry(3L, new Missing(MissingReason.NOT_FOUND))
			.containsEntry(4L, new Missing(MissingReason.RATE_LIMITED))
			.containsEntry(5L, new Missing(MissingReason.UNAVAILABLE))
			.containsEntry(6L, new Found(book(6L)));
	}

	@Test
	void 상품_없음은_캐시하고_장애와_한도_초과는_캐시하지_않는다() {
		FakeBookSearchClient client = new FakeBookSearchClient(id -> {
			if (id == 2L) {
				throw new BookSearchUnavailableException();
			}
			if (id == 3L) {
				return Optional.empty();
			}
			if (id == 4L) {
				throw new BookSearchRateLimitException(RateLimitScope.DAILY);
			}
			return Optional.of(book(id));
		});
		BookInfoService service = service(client);

		service.findAll(List.of(1L, 2L, 3L, 4L));
		service.findAll(List.of(1L, 2L, 3L, 4L));

		assertThat(client.calls(1L)).isEqualTo(1);
		assertThat(client.calls(3L)).isEqualTo(1);
		assertThat(client.calls(2L)).isEqualTo(2);
		assertThat(client.calls(4L)).isEqualTo(2);
	}

	@Test
	void 전체_대기_시간을_넘긴_책은_TIMEOUT이고_로딩은_계속되어_다음_요청에서_캐시에_적중한다() throws Exception {
		FakeBookSearchClient client = FakeBookSearchClient.allFound();
		client.gate = new CountDownLatch(1);
		BookInfoService service = service(client,
				new BookInfoProperties(TTL, 10_000, Duration.ofMillis(100), 100));

		// gate를 열지 않았으므로 대기 시간 안에 끝날 수 없다
		Map<Long, BookInfo> first = service.findAll(List.of(1L));
		assertThat(first.get(1L)).isEqualTo(new Missing(MissingReason.TIMEOUT));

		client.gate.countDown();
		Map<Long, BookInfo> second = awaitFound(service, 1L);

		assertThat(second.get(1L)).isEqualTo(new Found(book(1L)));
		assertThat(client.calls(1L)).isEqualTo(1);
	}

	// --- 캐시만 읽기 (#98 점진 로딩) ---

	@Test
	void findCached는_캐시에_없으면_PENDING이고_외부_호출을_시작하지_않는다() {
		FakeBookSearchClient client = FakeBookSearchClient.allFound();
		BookInfoService service = service(client);

		Map<Long, BookInfo> result = service.findCached(List.of(1L, 2L));

		assertThat(result).containsExactly(Map.entry(1L, new Missing(MissingReason.PENDING)),
				Map.entry(2L, new Missing(MissingReason.PENDING)));
		assertThat(client.totalCalls()).isZero();
	}

	@Test
	void findCached는_끝난_정상_결과와_상품_없음은_그대로_돌려준다() {
		FakeBookSearchClient client = new FakeBookSearchClient(id -> (id == 2L) ? Optional.empty() : Optional.of(book(id)));
		BookInfoService service = service(client);
		service.findAll(List.of(1L, 2L));

		Map<Long, BookInfo> result = service.findCached(List.of(1L, 2L));

		assertThat(result).containsEntry(1L, new Found(book(1L)))
			.containsEntry(2L, new Missing(MissingReason.NOT_FOUND));
		assertThat(client.totalCalls()).isEqualTo(2);
	}

	@Test
	void findCached는_로딩_중이면_PENDING이고_진행_중인_로딩을_끝내거나_취소하지_않는다() throws Exception {
		FakeBookSearchClient client = FakeBookSearchClient.allFound();
		client.gate = new CountDownLatch(1);
		BookInfoService service = service(client,
				new BookInfoProperties(TTL, 10_000, Duration.ofMillis(100), 100));
		// gate를 열지 않았으므로 로딩이 대기 시간을 넘겨 진행 중으로 남는다
		assertThat(service.findAll(List.of(1L)).get(1L)).isEqualTo(new Missing(MissingReason.TIMEOUT));
		assertThat(client.entered.await(5, TimeUnit.SECONDS)).isTrue();

		Map<Long, BookInfo> pending = service.findCached(List.of(1L));

		assertThat(pending.get(1L)).isEqualTo(new Missing(MissingReason.PENDING));
		// findCached가 공유 future를 건드리지 않았으므로, 진행 중이던 로딩이 그대로 끝나 캐시를 채운다 (외부 호출 1번)
		client.gate.countDown();
		awaitFound(service, 1L);
		assertThat(service.findCached(List.of(1L)).get(1L)).isEqualTo(new Found(book(1L)));
		assertThat(client.calls(1L)).isEqualTo(1);
	}

	@Test
	void findCached는_실패로_끝난_책을_TEMPORARY가_아니라_PENDING으로_둔다() {
		FakeBookSearchClient client = new FakeBookSearchClient(id -> {
			throw new BookSearchUnavailableException();
		});
		BookInfoService service = service(client);
		assertThat(service.findAll(List.of(1L)).get(1L)).isEqualTo(new Missing(MissingReason.UNAVAILABLE));

		// 실패한 future가 Caffeine에서 아직 빠지기 전이든 후든 PENDING (화면이 다시 채우게) 이고 외부 호출은 늘지 않는다
		assertThat(service.findCached(List.of(1L)).get(1L)).isEqualTo(new Missing(MissingReason.PENDING));
		assertThat(client.calls(1L)).isEqualTo(1);
	}

	/**
	 * gate를 연 뒤 진행 중이던 로딩이 끝나 Found가 될 때까지 다시 묻는다 (대기 시간이 100ms로 짧아서).
	 * 단언은 "결국 Found가 되고 외부 호출은 1번"이며, 몇 번째 시도에서 되는지는 단언하지 않는다
	 */
	private static Map<Long, BookInfo> awaitFound(BookInfoService service, long itemId) {
		for (int attempt = 0; attempt < 100; attempt++) {
			Map<Long, BookInfo> result = service.findAll(List.of(itemId));
			if (result.get(itemId) instanceof Found) {
				return result;
			}
		}
		throw new AssertionError("진행 중이던 로딩이 캐시에 들어가지 않음");
	}

	// --- 일일 한도 이후: 실제 Yes24 클라이언트 + 모의 HTTP ---

	@Test
	void RATE_002_이후_새_책은_호출_없이_정보_없음이고_캐시된_책은_그대로_보인다() {
		RestClient.Builder builder = RestClient.builder();
		MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();
		BookSearchClient client = Yes24TestClients.create(builder, time);
		server.expect(MockRestRequestMatchers.requestTo(detailUrl(900000301L)))
			.andRespond(withSuccess(detailSample(), MediaType.APPLICATION_JSON));
		server.expect(MockRestRequestMatchers.requestTo(detailUrl(2L)))
			.andRespond(withTooManyRequests().contentType(MediaType.APPLICATION_JSON)
				.body("{\"success\":false,\"errorCode\":\"RATE_002\",\"message\":\"일일 한도 초과\",\"data\":null}"));
		BookInfoService service = service(client);

		assertThat(service.findAll(List.of(900000301L)).get(900000301L)).isInstanceOf(Found.class);
		assertThat(service.findAll(List.of(2L)).get(2L)).isEqualTo(new Missing(MissingReason.RATE_LIMITED));

		// 3은 새 책: 예상 요청이 없으므로 HTTP가 나가면 UNAVAILABLE(AssertionError)이 되고 verify도 실패한다
		Map<Long, BookInfo> after = service.findAll(List.of(3L, 900000301L));

		assertThat(after.get(3L)).isEqualTo(new Missing(MissingReason.RATE_LIMITED));
		assertThat(after.get(900000301L)).isInstanceOf(Found.class);
		server.verify();
	}

	private static String detailUrl(long itemId) {
		return Yes24TestClients.BASE_URL + "/goods/itemDetail?searchType=ItemId&query=" + itemId + "&detail=Y";
	}

	private static String detailSample() {
		try (InputStream in = BookInfoServiceTest.class.getResourceAsStream("/yes24/yes24-detail-sample.json")) {
			return new String(in.readAllBytes(), StandardCharsets.UTF_8);
		}
		catch (IOException e) {
			throw new IllegalStateException(e);
		}
	}

}
