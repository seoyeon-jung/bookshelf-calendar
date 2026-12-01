package com.bookshelf.calendar.domain.book.search;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.bookshelf.calendar.external.booksearch.BookSearchClient;
import com.bookshelf.calendar.external.booksearch.BookSearchRateLimitException;
import com.bookshelf.calendar.external.booksearch.BookSearchResult;
import com.bookshelf.calendar.external.booksearch.BookSearchUnavailableException;
import com.bookshelf.calendar.external.booksearch.BookSummary;
import com.bookshelf.calendar.external.booksearch.RateLimitScope;
import com.bookshelf.calendar.support.FakeTime;
import java.text.Normalizer;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.function.Function;
import org.junit.jupiter.api.Test;

/**
 * 검색 결과 캐시와 검색어 정규화. 외부 API 대신 요청을 기록하는 가짜 BookSearchClient를 쓴다.
 * 캐시 로딩은 호출 스레드에서 바로 실행(Runnable::run)해서, Caffeine 완료 콜백(쓰기 시각 기록, 실패 제거)이
 * search() 안에서 끝나게 한다 (#9 교훈: 완료 콜백 타이밍 의존 제거). 동시 요청 합치기만 실제 executor와 래치를 쓴다.
 */
class BookSearchServiceTest {

	private static final Duration TTL = Duration.ofMinutes(10);
	private static final BookSearchProperties PROPERTIES = new BookSearchProperties(TTL, 1_000);

	private final FakeTime time = new FakeTime(Instant.parse("2026-12-01T05:00:00Z"));

	private record Request(String query, int page, int size) {
	}

	/** 요청을 기록하고, 동작은 검색어별로 정한다. gate가 있으면 열릴 때까지 응답을 붙잡는다 */
	private static final class FakeBookSearchClient implements BookSearchClient {

		private final Function<Request, BookSearchResult> behavior;
		private final List<Request> requests = new CopyOnWriteArrayList<>();
		private final CountDownLatch entered = new CountDownLatch(1);
		private volatile CountDownLatch gate = new CountDownLatch(0);

		FakeBookSearchClient(Function<Request, BookSearchResult> behavior) {
			this.behavior = behavior;
		}

		static FakeBookSearchClient returning() {
			return new FakeBookSearchClient(request -> result(request.page(), request.size()));
		}

		@Override
		public BookSearchResult search(String query, int page, int pageSize) {
			Request request = new Request(query, page, pageSize);
			requests.add(request);
			entered.countDown();
			try {
				gate.await();
			}
			catch (InterruptedException e) {
				Thread.currentThread().interrupt();
				throw new BookSearchUnavailableException();
			}
			return behavior.apply(request);
		}

		@Override
		public Optional<BookSummary> findByItemId(long itemId) {
			throw new UnsupportedOperationException();
		}

	}

	private static BookSearchResult result(int page, int size) {
		BookSummary book = new BookSummary(900000101L, "9780000001016", "샘플 도서 101", null, "테스트 저자", "테스트출판사",
				null, 150, 130, 200, 15, "국내도서", null, null, "https://www.yes24.com/product/goods/900000101");
		return new BookSearchResult(List.of(book), page, size, 404);
	}

	private BookSearchService service(BookSearchClient client) {
		return new BookSearchService(client, PROPERTIES, Runnable::run, time::nanoTime);
	}

	// --- 캐시 ---

	@Test
	void 같은_검색어를_두_번_검색하면_외부_호출은_1번이다() {
		FakeBookSearchClient client = FakeBookSearchClient.returning();
		BookSearchService service = service(client);

		BookSearchResult first = service.search("데미안", 1, 20);
		BookSearchResult second = service.search("데미안", 1, 20);

		assertThat(client.requests).hasSize(1);
		assertThat(second).isEqualTo(first);
	}

	@Test
	void 대소문자와_앞뒤_공백만_다른_검색어는_같은_키다() {
		FakeBookSearchClient client = FakeBookSearchClient.returning();
		BookSearchService service = service(client);

		service.search("  Demian  ", 1, 20);
		service.search("demian", 1, 20);
		service.search("DEMIAN", 1, 20);

		assertThat(client.requests).containsExactly(new Request("demian", 1, 20));
	}

	@Test
	void 연속_공백은_하나로_합친다() {
		FakeBookSearchClient client = FakeBookSearchClient.returning();
		BookSearchService service = service(client);

		service.search("헤르만   헤세\t데미안", 1, 20);
		service.search("헤르만 헤세 데미안", 1, 20);

		assertThat(client.requests).containsExactly(new Request("헤르만 헤세 데미안", 1, 20));
	}

	@Test
	void 자모가_분리된_NFD_한글도_NFC와_같은_키다() {
		FakeBookSearchClient client = FakeBookSearchClient.returning();
		BookSearchService service = service(client);
		String nfd = Normalizer.normalize("데미안", Normalizer.Form.NFD);
		assertThat(nfd).isNotEqualTo("데미안");

		service.search(nfd, 1, 20);
		service.search("데미안", 1, 20);

		assertThat(client.requests).containsExactly(new Request("데미안", 1, 20));
	}

	@Test
	void page나_size가_다르면_별도로_캐시한다() {
		FakeBookSearchClient client = FakeBookSearchClient.returning();
		BookSearchService service = service(client);

		service.search("데미안", 1, 20);
		service.search("데미안", 2, 20);
		service.search("데미안", 1, 10);
		service.search("데미안", 2, 20);

		assertThat(client.requests).containsExactly(new Request("데미안", 1, 20), new Request("데미안", 2, 20),
				new Request("데미안", 1, 10));
	}

	@Test
	void 빈_결과도_캐시한다() {
		FakeBookSearchClient client = new FakeBookSearchClient(
				request -> BookSearchResult.empty(request.page(), request.size()));
		BookSearchService service = service(client);

		service.search("없는책", 1, 20);
		BookSearchResult second = service.search("없는책", 1, 20);

		assertThat(client.requests).hasSize(1);
		assertThat(second.items()).isEmpty();
	}

	@Test
	void TTL_10분이_지나면_다시_조회한다() {
		FakeBookSearchClient client = FakeBookSearchClient.returning();
		BookSearchService service = service(client);
		service.search("데미안", 1, 20);

		time.advance(TTL.minusSeconds(1));
		service.search("데미안", 1, 20);
		assertThat(client.requests).hasSize(1);

		time.advance(Duration.ofSeconds(1));
		service.search("데미안", 1, 20);
		assertThat(client.requests).hasSize(2);
	}

	// --- 실패 ---

	@Test
	void 장애는_캐시하지_않고_원래_예외를_그대로_던진다() {
		FakeBookSearchClient client = new FakeBookSearchClient(request -> {
			throw new BookSearchUnavailableException();
		});
		BookSearchService service = service(client);

		assertThatThrownBy(() -> service.search("데미안", 1, 20)).isExactlyInstanceOf(BookSearchUnavailableException.class);
		assertThatThrownBy(() -> service.search("데미안", 1, 20)).isExactlyInstanceOf(BookSearchUnavailableException.class);

		assertThat(client.requests).hasSize(2);
	}

	@Test
	void 한도_초과는_캐시하지_않고_원래_예외를_그대로_던진다() {
		FakeBookSearchClient client = new FakeBookSearchClient(request -> {
			throw new BookSearchRateLimitException(RateLimitScope.DAILY);
		});
		BookSearchService service = service(client);

		assertThatThrownBy(() -> service.search("데미안", 1, 20)).isInstanceOfSatisfying(
				BookSearchRateLimitException.class, e -> assertThat(e.getScope()).isEqualTo(RateLimitScope.DAILY));
		assertThatThrownBy(() -> service.search("데미안", 1, 20)).isInstanceOf(BookSearchRateLimitException.class);

		assertThat(client.requests).hasSize(2);
	}

	@Test
	void 정규화_후_빈_검색어는_호출하지_않고_거부한다() {
		FakeBookSearchClient client = FakeBookSearchClient.returning();
		BookSearchService service = service(client);

		assertThatThrownBy(() -> service.search(" \t ", 1, 20)).isInstanceOf(IllegalArgumentException.class);
		assertThatThrownBy(() -> service.search(null, 1, 20)).isInstanceOf(IllegalArgumentException.class);
		assertThat(client.requests).isEmpty();
	}

	// --- 동시 요청 합치기: 실제 executor ---

	@Test
	void 같은_검색어_동시_요청_10개는_외부_호출_1번으로_합쳐진다() throws Exception {
		FakeBookSearchClient client = FakeBookSearchClient.returning();
		client.gate = new CountDownLatch(1);
		CountDownLatch start = new CountDownLatch(1);
		CountDownLatch arrived = new CountDownLatch(10);
		List<Future<BookSearchResult>> results = new ArrayList<>();
		try (ExecutorService loaders = Executors.newVirtualThreadPerTaskExecutor();
				ExecutorService callers = Executors.newFixedThreadPool(10)) {
			BookSearchService service = new BookSearchService(client, PROPERTIES, loaders, time::nanoTime);
			for (int i = 0; i < 10; i++) {
				results.add(callers.submit(() -> {
					start.await();
					arrived.countDown();
					return service.search("데미안", 1, 20);
				}));
			}
			start.countDown();
			// 첫 로딩이 시작되고 10개 요청이 모두 도착할 때까지 로딩을 붙잡는다.
			// 늦게 도착한 요청은 진행 중 로딩에 합류하거나 캐시에 적중하므로 어느 쪽이든 호출 수는 1이어야 한다
			assertThat(client.entered.await(5, TimeUnit.SECONDS)).isTrue();
			assertThat(arrived.await(5, TimeUnit.SECONDS)).isTrue();
			client.gate.countDown();

			for (Future<BookSearchResult> result : results) {
				assertThat(result.get(5, TimeUnit.SECONDS).totalCount()).isEqualTo(404);
			}
		}
		assertThat(client.requests).hasSize(1);
	}

}
