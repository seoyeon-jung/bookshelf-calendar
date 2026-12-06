package com.bookshelf.calendar.domain.book.search;

import com.bookshelf.calendar.external.booksearch.BookSearchClient;
import com.bookshelf.calendar.external.booksearch.BookSearchResult;
import com.bookshelf.calendar.external.booksearch.BookSearchUnavailableException;
import com.github.benmanes.caffeine.cache.AsyncLoadingCache;
import com.github.benmanes.caffeine.cache.CacheLoader;
import com.github.benmanes.caffeine.cache.Caffeine;
import com.github.benmanes.caffeine.cache.Ticker;
import java.text.Normalizer;
import java.util.Locale;
import java.util.concurrent.CancellationException;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CompletionException;
import java.util.concurrent.Executor;
import java.util.concurrent.ExecutorService;
import java.util.regex.Pattern;

/**
 * 도서 검색 + 검색 결과 메모리 캐시. 같은 검색어를 반복 호출해도 외부 API(일 2만·초당 10건)를 다시 부르지 않는다.
 * 검색 결과는 메모리(Caffeine)에만 짧게 두고 DB·파일·로그에 남기지 않는다.
 * <ul>
 * <li>키: (정규화한 검색어, page, size). 정규화한 검색어를 외부 API 요청에도 그대로 써서 같은 키는 항상 같은 요청이 된다</li>
 * <li>AsyncLoadingCache: 같은 키의 동시 요청은 진행 중인 로딩을 함께 기다려 외부 호출 1번. 외부 호출 중에 캐시 내부 락을 잡지 않는다</li>
 * <li>캐시하는 것: 결과(빈 결과 포함). 캐시하지 않는 것: 장애·한도 초과 (예외로 끝난 로딩)</li>
 * </ul>
 */
public class BookSearchService implements AutoCloseable {

	private static final Pattern WHITESPACES = Pattern.compile("\\s+");

	/** 캐시 키 */
	record SearchKey(String query, int page, int size) {
	}

	private final AsyncLoadingCache<SearchKey, BookSearchResult> cache;
	private final Executor executor;

	/**
	 * @param executor 캐시 로딩 executor (운영: 가상 스레드). ExecutorService면 {@link #close()}에서 종료한다
	 * @param ticker 캐시 만료 시간을 재는 시계 (테스트에서 가짜 시간)
	 */
	public BookSearchService(BookSearchClient client, BookSearchProperties properties, Executor executor,
			Ticker ticker) {
		this.executor = executor;
		CacheLoader<SearchKey, BookSearchResult> loader = key -> client.search(key.query(), key.page(), key.size());
		this.cache = Caffeine.newBuilder()
			.expireAfterWrite(properties.cacheTtl())
			.maximumSize(properties.cacheMaxSize())
			.executor(executor)
			.ticker(ticker)
			.buildAsync(loader);
	}

	/**
	 * @throws IllegalArgumentException 정규화 후 검색어가 비어 있음 (외부 호출 없이 거부)
	 * @throws com.bookshelf.calendar.external.booksearch.BookSearchException 외부 API 실패 (클라이언트 예외를 그대로)
	 */
	public BookSearchResult search(String query, int page, int size) {
		String normalized = normalize(query);
		if (normalized.isEmpty()) {
			throw new IllegalArgumentException("검색어가 비어 있습니다.");
		}
		CompletableFuture<BookSearchResult> future = getOrReload(new SearchKey(normalized, page, size));
		try {
			return future.join();
		}
		catch (CompletionException e) {
			// 캐시 로딩이 감싼 원래 예외(BookSearch*)를 그대로 던져 전역 핸들러가 상태 코드를 정하게 한다
			if (e.getCause() instanceof RuntimeException cause) {
				throw cause;
			}
			if (e.getCause() instanceof Error error) {
				throw error;
			}
			throw new BookSearchUnavailableException();
		}
		catch (CancellationException e) {
			throw new BookSearchUnavailableException();
		}
	}

	/**
	 * 검색어 정규화: 앞뒤 공백 제거 → 연속 공백 하나로 → NFC(자모가 분리된 한글을 합침) → 소문자(영문, Locale.ROOT).
	 * macOS 등에서는 한글이 NFD로 들어올 수 있어 NFC로 맞추지 않으면 같은 검색어가 다른 키·다른 요청이 된다.
	 */
	static String normalize(String query) {
		if (query == null) {
			return "";
		}
		String collapsed = WHITESPACES.matcher(query.strip()).replaceAll(" ");
		return Normalizer.normalize(collapsed, Normalizer.Form.NFC).toLowerCase(Locale.ROOT);
	}

	/**
	 * Caffeine은 예외로 끝난 future를 완료 콜백에서 캐시에서 빼는데, 콜백 실행 순서는 보장되지 않아 잠깐 남아 있을 수 있다.
	 * 요청 전에 이미 실패로 끝나 있던 future만 같은 future일 때 조건부로 지운다 (BookInfoService와 같은 처리).
	 * get 이후에 확인하면 이번 요청이 시작한 로딩의 빠른 실패와 구분하지 못해 외부 호출이 1번 더 나간다.
	 */
	private CompletableFuture<BookSearchResult> getOrReload(SearchKey key) {
		CompletableFuture<BookSearchResult> existing = cache.getIfPresent(key);
		if (existing != null && existing.isCompletedExceptionally()) {
			cache.asMap().remove(key, existing);
		}
		return cache.get(key);
	}

	/** 운영 executor(가상 스레드)를 종료한다 */
	@Override
	public void close() {
		if (executor instanceof ExecutorService executorService) {
			executorService.shutdownNow();
		}
	}

}
