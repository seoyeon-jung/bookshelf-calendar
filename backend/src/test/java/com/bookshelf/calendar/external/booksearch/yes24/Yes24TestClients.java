package com.bookshelf.calendar.external.booksearch.yes24;

import com.bookshelf.calendar.external.booksearch.BookSearchClient;
import com.bookshelf.calendar.support.FakeTime;
import java.time.Duration;
import java.time.ZoneId;
import org.springframework.web.client.RestClient;

/**
 * 다른 패키지의 테스트(BookInfoServiceTest 등)가 실제 Yes24 클라이언트를 가짜 시간으로 만들 수 있게 하는 테스트 전용 팩토리.
 * Yes24BookSearchClient 생성자는 package-private이라 여기서 감싼다.
 */
public final class Yes24TestClients {

	public static final String BASE_URL = "https://apis.yes24.com/v1";
	public static final String TEST_KEY = "test-key";

	private Yes24TestClients() {
	}

	/**
	 * @param builder MockRestServiceServer가 묶인 빌더
	 */
	public static BookSearchClient create(RestClient.Builder builder, FakeTime time) {
		Yes24Properties properties = new Yes24Properties(BASE_URL, TEST_KEY, Duration.ofSeconds(2),
				Duration.ofSeconds(3));
		SlidingWindowRateLimiter limiter = new SlidingWindowRateLimiter(10, Duration.ofSeconds(3), time::nanoTime,
				time::sleepNanos);
		return new Yes24BookSearchClient(builder, properties,
				new Yes24CallGuard(limiter, time.clock(), ZoneId.of("Asia/Seoul")));
	}

}
