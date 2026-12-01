package com.bookshelf.calendar.external.booksearch.yes24;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.bookshelf.calendar.external.booksearch.BookSearchClient;
import com.bookshelf.calendar.external.booksearch.BookSearchResult;
import com.bookshelf.calendar.external.booksearch.BookSearchUnavailableException;
import com.sun.net.httpserver.HttpServer;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.ServerSocket;
import java.time.Duration;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.web.client.RestClient;

/**
 * 실제 HTTP 통신으로 타임아웃·연결 실패를 검증한다.
 * MockRestServiceServer는 요청 팩토리를 바꿔치기해서 타임아웃 설정이 적용되는지 확인할 수 없으므로,
 * JDK 내장 HttpServer(com.sun.net.httpserver)를 localhost에 띄우고 운영과 같은 요청 팩토리(Yes24ClientConfig)를 쓴다.
 * 실제 YES24는 호출하지 않는다.
 */
class Yes24BookSearchClientTimeoutTest {

	private static final Duration CONNECT_TIMEOUT = Duration.ofSeconds(1);
	private static final Duration READ_TIMEOUT = Duration.ofMillis(300);
	private static final long SERVER_DELAY_MILLIS = 2_000;

	private HttpServer server;
	private ExecutorService executor;
	/** 응답 지연 핸들러를 테스트 종료 시 깨우기 위한 래치 */
	private final CountDownLatch release = new CountDownLatch(1);

	@BeforeEach
	void startServer() throws IOException {
		server = HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(), 0), 0);
		executor = Executors.newCachedThreadPool();
		server.setExecutor(executor);
		server.start();
	}

	@AfterEach
	void stopServer() {
		release.countDown();
		server.stop(0);
		executor.shutdownNow();
	}

	private String baseUrl() {
		return "http://127.0.0.1:" + server.getAddress().getPort() + "/v1";
	}

	private static BookSearchClient realClient(String baseUrl) {
		Yes24Properties properties = new Yes24Properties(baseUrl, "test-key", CONNECT_TIMEOUT, READ_TIMEOUT);
		RestClient.Builder builder = RestClient.builder().requestFactory(Yes24ClientConfig.requestFactory(properties));
		return new Yes24BookSearchClient(builder, properties);
	}

	private static byte[] sample(String name) throws IOException {
		try (InputStream in = Yes24BookSearchClientTimeoutTest.class.getResourceAsStream("/yes24/" + name)) {
			return in.readAllBytes();
		}
	}

	@Test
	void 응답이_읽기_타임아웃보다_늦으면_장애_예외다() {
		server.createContext("/v1/goods/itemList", exchange -> {
			try {
				release.await(SERVER_DELAY_MILLIS, TimeUnit.MILLISECONDS);
			}
			catch (InterruptedException e) {
				Thread.currentThread().interrupt();
			}
			exchange.sendResponseHeaders(200, -1);
			exchange.close();
		});
		BookSearchClient client = realClient(baseUrl());

		long start = System.nanoTime();
		assertThatThrownBy(() -> client.search("데미안", 1, 20)).isInstanceOf(BookSearchUnavailableException.class);
		long elapsedMillis = Duration.ofNanos(System.nanoTime() - start).toMillis();

		// 서버 지연(2초)을 다 기다리지 않고 읽기 타임아웃 근처에서 끊겨야 한다
		assertThat(elapsedMillis).isLessThan(SERVER_DELAY_MILLIS);
	}

	@Test
	void 연결이_거부되면_장애_예외다() throws IOException {
		int closedPort;
		try (ServerSocket socket = new ServerSocket(0, 0, InetAddress.getLoopbackAddress())) {
			closedPort = socket.getLocalPort();
		}
		BookSearchClient client = realClient("http://127.0.0.1:" + closedPort + "/v1");

		assertThatThrownBy(() -> client.search("데미안", 1, 20)).isInstanceOf(BookSearchUnavailableException.class);
	}

	/**
	 * 기준선: 같은 실제 요청 팩토리로 정상 응답을 받으면 변환까지 된다.
	 * 실제로 전송된 경로(/v1 + /goods/itemList), 인코딩된 쿼리, 헤더를 서버 쪽에서 확인한다.
	 */
	@Test
	void 실제_HTTP_요청의_경로_쿼리_헤더와_응답_변환() throws IOException {
		byte[] body = sample("yes24-sample-ko.json");
		AtomicReference<String> path = new AtomicReference<>();
		AtomicReference<String> rawQuery = new AtomicReference<>();
		AtomicReference<String> apiKey = new AtomicReference<>();
		server.createContext("/", exchange -> {
			path.set(exchange.getRequestURI().getRawPath());
			rawQuery.set(exchange.getRequestURI().getRawQuery());
			apiKey.set(exchange.getRequestHeaders().getFirst("X-Api-Key"));
			exchange.getResponseHeaders().set("Content-Type", "application/json");
			exchange.sendResponseHeaders(200, body.length);
			try (OutputStream out = exchange.getResponseBody()) {
				out.write(body);
			}
		});
		BookSearchClient client = realClient(baseUrl());

		BookSearchResult result = client.search("데미안", 1, 3);

		assertThat(path.get()).isEqualTo("/v1/goods/itemList");
		assertThat(rawQuery.get())
			.isEqualTo("query=%EB%8D%B0%EB%AF%B8%EC%95%88&category=BOOK&detail=Y&page=1&pageSize=3");
		assertThat(apiKey.get()).isEqualTo("test-key");
		assertThat(result.items()).hasSize(2);
		assertThat(result.items().get(0).title()).isEqualTo("샘플 도서 101");
	}

}
