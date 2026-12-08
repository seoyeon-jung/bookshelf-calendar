package com.bookshelf.calendar.domain.book.info;

import com.bookshelf.calendar.domain.book.info.BookInfo.Found;
import com.bookshelf.calendar.domain.book.info.BookInfo.Missing;
import com.bookshelf.calendar.domain.book.info.BookInfo.MissingReason;
import com.bookshelf.calendar.external.booksearch.BookSearchClient;
import com.bookshelf.calendar.external.booksearch.BookSearchRateLimitException;
import com.bookshelf.calendar.external.booksearch.BookSummary;
import com.github.benmanes.caffeine.cache.AsyncLoadingCache;
import com.github.benmanes.caffeine.cache.CacheLoader;
import com.github.benmanes.caffeine.cache.Caffeine;
import com.github.benmanes.caffeine.cache.Ticker;
import java.util.Collection;
import java.util.EnumMap;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.concurrent.CancellationException;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CompletionException;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.Executor;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import lombok.extern.slf4j.Slf4j;

/**
 * 여러 권의 도서 정보를 itemId로 조회한다. 외부 API(YES24)는 단건 조회만 지원하므로 책마다 1번씩 부르고,
 * 결과는 Caffeine 메모리 캐시에만 짧게 보관한다 (상품 정보 DB 저장 금지).
 * <ul>
 * <li>AsyncLoadingCache: 같은 itemId를 동시에 요청하면 진행 중인 로딩(future)을 함께 기다려 외부 호출은 1번이다.
 * 서로 다른 책은 executor(가상 스레드)에서 병렬로 로딩한다. 초당 호출 수는 클라이언트의 보호기가 제한한다</li>
 * <li>캐시하는 것: 상품 있음(Optional.of), 상품 없음(Optional.empty). 캐시하지 않는 것: 장애·한도 초과
 * (로딩이 예외로 끝난 future는 Caffeine이 캐시에서 뺀다)</li>
 * <li>예외를 밖으로 던지지 않는다. 실패한 책만 {@link Missing}이고 나머지는 정상 반환한다 (입력 오류만 예외)</li>
 * <li>캐시가 가진 공유 future에 completeOnTimeout·cancel·obtrudeValue를 쓰지 않는다. 대체 값이 캐시에 들어가거나
 * 진행 중 로딩이 버려지기 때문이다. 대기 시간을 넘긴 로딩은 계속 진행되어 끝나면 캐시를 채운다</li>
 * </ul>
 */
@Slf4j
public class BookInfoService implements AutoCloseable {

	private final AsyncLoadingCache<Long, Optional<BookSummary>> cache;
	private final BookInfoProperties properties;
	private final Executor executor;

	/**
	 * @param executor 캐시 로딩을 실행할 executor (운영: 가상 스레드). ExecutorService면 {@link #close()}에서 종료한다
	 * @param ticker 캐시 만료 시간을 재는 시계 (테스트에서 가짜 시간)
	 */
	public BookInfoService(BookSearchClient client, BookInfoProperties properties, Executor executor, Ticker ticker) {
		this.properties = properties;
		this.executor = executor;
		CacheLoader<Long, Optional<BookSummary>> loader = client::findByItemId;
		this.cache = Caffeine.newBuilder()
			.expireAfterWrite(properties.cacheTtl())
			.maximumSize(properties.cacheMaxSize())
			.executor(executor)
			.ticker(ticker)
			.buildAsync(loader);
	}

	/**
	 * @param itemIds YES24 상품 번호 (CUSTOM 책은 호출하는 쪽에서 제외). 중복은 한 번만 조회한다
	 * @return 입력 순서를 유지한 itemId → 조회 결과. 모든 itemId가 키로 들어 있다
	 * @throws IllegalArgumentException 입력이 null, null·1 미만 itemId 포함, 서로 다른 itemId가 최대 권수 초과
	 */
	public Map<Long, BookInfo> findAll(Collection<Long> itemIds) {
		Set<Long> ids = validate(itemIds);
		long startNanos = System.nanoTime();

		Map<Long, CompletableFuture<Optional<BookSummary>>> futures = new LinkedHashMap<>();
		CacheUse use = new CacheUse();
		for (Long id : ids) {
			use.count(cache.getIfPresent(id));
			futures.put(id, getOrReload(id));
		}
		awaitAll(futures);

		Map<Long, BookInfo> result = new LinkedHashMap<>();
		futures.forEach((id, future) -> result.put(id, toBookInfo(future)));
		logLookup(use, result, System.nanoTime() - startNanos);
		return result;
	}

	/**
	 * 캐시에 끝난 결과가 있는 책만 바로 돌려주고, 없거나 로딩 중이면 {@link MissingReason#PENDING} (#98 점진 로딩).
	 * 외부 호출을 시작하지 않고 기다리지도 않는다: 목록 화면이 YES24 초당 제한(10건)에 묶이지 않고 바로 응답하게 한다.
	 * 이전 조회가 실패로 끝난 책도 PENDING이다 (실패는 캐시하지 않으므로 다시 조회하면 보일 수 있다).
	 * @param itemIds YES24 상품 번호. 중복은 한 번만
	 * @return 입력 순서를 유지한 itemId → 결과. 모든 itemId가 키로 들어 있다
	 * @throws IllegalArgumentException findAll과 같은 입력 검증
	 */
	public Map<Long, BookInfo> findCached(Collection<Long> itemIds) {
		Set<Long> ids = validate(itemIds);
		Map<Long, BookInfo> result = new LinkedHashMap<>();
		int hit = 0;
		for (Long id : ids) {
			CompletableFuture<Optional<BookSummary>> existing = cache.getIfPresent(id);
			if (existing != null && existing.isDone() && !existing.isCompletedExceptionally()) {
				result.put(id, toBookInfo(existing));
				hit++;
			}
			else {
				result.put(id, new Missing(MissingReason.PENDING));
			}
		}
		log.info("[book-info-cached] requested={} hit={} pending={}", result.size(), hit, result.size() - hit);
		return result;
	}

	/**
	 * 요청 시점의 캐시 상태 (#98 측정). hit: 이미 끝난 정상 결과, joined: 다른 요청이 진행 중인 로딩에 합류,
	 * loaded: 이번 요청이 외부 호출을 시작 (없음 또는 이전 실패).
	 * 측정용 근사값이다: 세기와 실제 조회(getOrReload) 사이에 다른 요청이 상태를 바꿀 수 있다
	 */
	private static final class CacheUse {

		int hit;
		int joined;
		int loaded;

		void count(CompletableFuture<Optional<BookSummary>> existing) {
			if (existing == null || existing.isCompletedExceptionally()) {
				loaded++;
			}
			else if (existing.isDone()) {
				hit++;
			}
			else {
				joined++;
			}
		}

	}

	/**
	 * 여러 권 조회 1번의 측정 로그 (#98 로딩 속도). 건수와 시간만 남긴다: itemId·제목 등 도서 정보는 남기지 않는다
	 * (YES24 약관: 상품 정보를 DB·파일·로그에 남기지 않음)
	 */
	private static void logLookup(CacheUse use, Map<Long, BookInfo> result, long elapsedNanos) {
		Map<MissingReason, Integer> missing = new EnumMap<>(MissingReason.class);
		for (BookInfo info : result.values()) {
			if (info instanceof Missing m) {
				missing.merge(m.reason(), 1, Integer::sum);
			}
		}
		log.info("[book-info] requested={} hit={} joined={} loaded={} timeout={} rateLimited={} unavailable={} notFound={} elapsedMs={}",
				result.size(), use.hit, use.joined, use.loaded, missing.getOrDefault(MissingReason.TIMEOUT, 0),
				missing.getOrDefault(MissingReason.RATE_LIMITED, 0), missing.getOrDefault(MissingReason.UNAVAILABLE, 0),
				missing.getOrDefault(MissingReason.NOT_FOUND, 0), TimeUnit.NANOSECONDS.toMillis(elapsedNanos));
	}

	/**
	 * Caffeine은 예외로 끝난 future를 캐시에서 빼지만, 그 제거는 future 완료 후 실행되는 콜백이라 다른 대기자(allOf 등)보다
	 * 늦게 실행될 수 있다 (콜백 실행 순서 보장 없음). 그 사이에 들어온 요청이 이전 요청의 실패를 받으면 장애가 캐시된 것처럼
	 * 보이므로, 요청 전에 이미 실패로 끝나 있던 future만 같은 future일 때 조건부로 지운다.
	 * <p>
	 * get 이후가 아니라 요청 전 상태만 보는 이유: get 직후에 실패를 확인하면 이번 요청이 방금 시작한 로딩이 빨리 실패한 경우와
	 * 이전 실패를 구분하지 못해 외부 호출이 1번 더 나간다. 진행 중인 로딩에 합류했다가 함께 실패하는 경우는 그대로 실패로 처리한다.
	 */
	private CompletableFuture<Optional<BookSummary>> getOrReload(Long id) {
		CompletableFuture<Optional<BookSummary>> existing = cache.getIfPresent(id);
		if (existing != null && existing.isCompletedExceptionally()) {
			cache.asMap().remove(id, existing);
		}
		return cache.get(id);
	}

	private Set<Long> validate(Collection<Long> itemIds) {
		if (itemIds == null) {
			throw new IllegalArgumentException("itemIds가 null입니다.");
		}
		Set<Long> ids = new LinkedHashSet<>();
		for (Long id : itemIds) {
			if (id == null || id < 1) {
				throw new IllegalArgumentException("itemId는 1 이상이어야 합니다.");
			}
			ids.add(id);
		}
		if (ids.size() > properties.maxItems()) {
			throw new IllegalArgumentException("한 번에 조회할 수 있는 책은 최대 " + properties.maxItems() + "권입니다.");
		}
		return ids;
	}

	/** 모두 끝나거나 대기 시간이 다 될 때까지 기다린다. 실패·타임아웃은 여기서 판단하지 않고 future별로 본다 */
	private void awaitAll(Map<Long, CompletableFuture<Optional<BookSummary>>> futures) {
		if (futures.isEmpty()) {
			return;
		}
		CompletableFuture<Void> all = CompletableFuture.allOf(futures.values().toArray(CompletableFuture[]::new));
		try {
			all.get(properties.lookupTimeout().toNanos(), TimeUnit.NANOSECONDS);
		}
		catch (InterruptedException e) {
			Thread.currentThread().interrupt();
		}
		catch (ExecutionException | TimeoutException e) {
			// 일부 실패 또는 대기 시간 초과: 끝난 것만 결과로 쓰고 나머지는 TIMEOUT
		}
	}

	private static BookInfo toBookInfo(CompletableFuture<Optional<BookSummary>> future) {
		if (!future.isDone()) {
			return new Missing(MissingReason.TIMEOUT);
		}
		try {
			Optional<BookSummary> book = future.join();
			return book.<BookInfo>map(Found::new).orElseGet(() -> new Missing(MissingReason.NOT_FOUND));
		}
		catch (CompletionException e) {
			return (e.getCause() instanceof BookSearchRateLimitException) ? new Missing(MissingReason.RATE_LIMITED)
					: new Missing(MissingReason.UNAVAILABLE);
		}
		catch (CancellationException e) {
			return new Missing(MissingReason.UNAVAILABLE);
		}
	}

	/** 운영 executor(가상 스레드)를 종료한다. 초당 제한으로 잠들어 있는 로딩은 인터럽트되어 정보 없음으로 끝난다 */
	@Override
	public void close() {
		if (executor instanceof ExecutorService executorService) {
			executorService.shutdownNow();
		}
	}

}
