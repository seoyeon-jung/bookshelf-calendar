package com.bookshelf.calendar.domain.userbook;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.bookshelf.calendar.TestcontainersConfiguration;
import com.bookshelf.calendar.common.error.BusinessException;
import com.bookshelf.calendar.common.error.ErrorCode;
import com.bookshelf.calendar.domain.member.Member;
import com.bookshelf.calendar.domain.member.MemberRepository;
import com.bookshelf.calendar.external.booksearch.BookSearchClient;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.simple.SimpleJdbcInsert;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * READING 10권 제한의 동시 요청 100개 (실제 MySQL 8.4, Testcontainers). 100개 스레드를 CountDownLatch로 같은 순간에 출발시킨다.
 * <ul>
 * <li>book 행을 미리 넣어 담기가 "기존 책" 경로를 타게 한다 (YES24·BookInfoService를 거치지 않아 측정이 오염되지 않는다)</li>
 * <li>커넥션 풀은 기본값(Hikari 10)이다. 풀 대기도 요청 시간에 포함되며, 조건부 UPDATE 실험(P1)과 같은 조건으로 비교한다</li>
 * <li>시간은 단언하지 않고 한 줄로 출력만 한다 (CI 러너 속도에 흔들리지 않게). 출력은 build/test-results의 system-out에 남는다</li>
 * </ul>
 * 테스트 구성(@MockitoBean BookSearchClient 하나)은 다른 동시성 테스트와 같게 두어 컨텍스트를 공유한다.
 */
@SpringBootTest
@Import(TestcontainersConfiguration.class)
class ReadingLimitConcurrencyTest {

	private static final int REQUESTS = 100;

	private static final int LIMIT = 10;

	@Autowired
	UserBookService userBookService;

	@Autowired
	UserBookStatusService userBookStatusService;

	@Autowired
	MemberRepository memberRepository;

	@Autowired
	JdbcTemplate jdbcTemplate;

	@Autowired
	PlatformTransactionManager transactionManager;

	@MockitoBean
	BookSearchClient bookSearchClient;

	@AfterEach
	void cleanUp() {
		// FK 순서: reading_cycle -> user_book -> book -> users
		jdbcTemplate.update("DELETE FROM reading_cycle");
		jdbcTemplate.update("DELETE FROM user_book");
		jdbcTemplate.update("DELETE FROM book");
		memberRepository.deleteAllInBatch();
	}

	// --- 데이터 준비 ---

	private Long member(String oauthId) {
		return memberRepository.save(Member.create("독자", "KAKAO", oauthId)).getId();
	}

	private long insert(String table, Map<String, Object> values) {
		return new SimpleJdbcInsert(jdbcTemplate).withTableName(table)
			.usingGeneratedKeyColumns("id")
			.executeAndReturnKey(values)
			.longValue();
	}

	private long book(long itemId) {
		return insert("book", Map.of("source", "YES24", "isbn13", "978" + String.format("%010d", itemId),
				"yes24_item_id", itemId, "created_at", LocalDateTime.of(2026, 1, 1, 0, 0)));
	}

	/** 서재 항목. READING·PAUSED면 회독 1도 만든다 */
	private long userBook(Long memberId, long itemId, String status) {
		long userBookId = insert("user_book", Map.of("user_id", memberId, "book_id", book(itemId), "status", status,
				"created_at", LocalDateTime.of(2026, 11, 1, 0, 0)));
		if (status.equals("READING") || status.equals("PAUSED")) {
			Map<String, Object> values = new HashMap<>();
			values.put("user_book_id", userBookId);
			values.put("user_id", memberId);
			values.put("cycle_no", 1);
			values.put("started_at", LocalDate.of(2026, 11, 3));
			insert("reading_cycle", values);
		}
		return userBookId;
	}

	/** READING n권을 미리 채운다 */
	private void readingBooks(Long memberId, long firstItemId, int n) {
		for (int i = 0; i < n; i++) {
			userBook(memberId, firstItemId + i, "READING");
		}
	}

	private Callable<Object> addReading(Long memberId, long itemId) {
		return () -> userBookService.addYes24Book(memberId, itemId, UserBookStatus.READING);
	}

	private Callable<Object> changeToReading(Long memberId, long userBookId) {
		return () -> userBookStatusService.changeStatus(memberId, userBookId, UserBookStatus.READING);
	}

	// --- 동시 실행과 측정 ---

	/** 요청 하나의 결과(성공 값 또는 예외)와 걸린 시간 */
	private record Outcome(Object result, long nanos) {

		boolean success() {
			return result instanceof UserBookService.Added || result instanceof UserBookStatusService.Changed;
		}

		boolean limitExceeded() {
			return result instanceof BusinessException be && be.getErrorCode() == ErrorCode.READING_LIMIT_EXCEEDED;
		}

	}

	private record Run(List<Outcome> outcomes, long totalNanos) {

		long successes() {
			return outcomes.stream().filter(Outcome::success).count();
		}

		long limitExceeded() {
			return outcomes.stream().filter(Outcome::limitExceeded).count();
		}

		List<Object> others() {
			return outcomes.stream().filter(o -> !o.success() && !o.limitExceeded()).map(Outcome::result).toList();
		}

	}

	private Run runConcurrently(List<Callable<Object>> tasks) throws Exception {
		int threads = tasks.size();
		ExecutorService executor = Executors.newFixedThreadPool(threads);
		CountDownLatch ready = new CountDownLatch(threads);
		CountDownLatch start = new CountDownLatch(1);
		List<Future<Outcome>> futures = new ArrayList<>();
		try {
			for (Callable<Object> task : tasks) {
				futures.add(executor.submit(() -> {
					ready.countDown();
					start.await();
					long begin = System.nanoTime();
					Object result;
					try {
						result = task.call();
					}
					catch (Exception e) {
						result = e;
					}
					return new Outcome(result, System.nanoTime() - begin);
				}));
			}
			assertThat(ready.await(10, TimeUnit.SECONDS)).isTrue();
			long begin = System.nanoTime();
			start.countDown();

			List<Outcome> outcomes = new ArrayList<>();
			for (Future<Outcome> future : futures) {
				try {
					outcomes.add(future.get(60, TimeUnit.SECONDS));
				}
				catch (ExecutionException e) {
					outcomes.add(new Outcome(e.getCause(), 0));
				}
			}
			return new Run(outcomes, System.nanoTime() - begin);
		}
		finally {
			executor.shutdownNow();
		}
	}

	/** nearest-rank 백분위 (ms) */
	private static long percentileMillis(List<Outcome> outcomes, double p) {
		List<Long> sorted = outcomes.stream().map(Outcome::nanos).sorted().toList();
		int index = (int) Math.ceil(p * sorted.size()) - 1;
		return TimeUnit.NANOSECONDS.toMillis(sorted.get(Math.max(index, 0)));
	}

	private void report(String scenario, Run run, int reading) {
		System.out.printf("[reading-limit] scenario=%s requests=%d success=%d limit409=%d other=%d reading=%d"
				+ " total=%dms p50=%dms p95=%dms%n", scenario, run.outcomes().size(), run.successes(),
				run.limitExceeded(), run.others().size(), reading, TimeUnit.NANOSECONDS.toMillis(run.totalNanos()),
				percentileMillis(run.outcomes(), 0.50), percentileMillis(run.outcomes(), 0.95));
	}

	private int readingCount(Long memberId) {
		return jdbcTemplate.queryForObject("SELECT COUNT(*) FROM user_book WHERE user_id = ? AND status = 'READING'",
				Integer.class, memberId);
	}

	/** READING인데 회독이 없는 항목 수 (담기·WISH→READING은 회독을 같은 트랜잭션에서 만든다) */
	private int readingWithoutCycle(Long memberId) {
		return jdbcTemplate.queryForObject("""
				SELECT COUNT(*) FROM user_book ub
				WHERE ub.user_id = ? AND ub.status = 'READING'
				  AND NOT EXISTS (SELECT 1 FROM reading_cycle rc WHERE rc.user_book_id = ub.id)
				""", Integer.class, memberId);
	}

	private void assertLimitKept(String scenario, Run run, Long memberId, int expectedSuccesses) {
		int reading = readingCount(memberId);
		report(scenario, run, reading);
		assertThat(run.others()).as("예상하지 못한 예외(500·락 타임아웃·커넥션 고갈)가 없어야 한다").isEmpty();
		assertThat(reading).as("READING은 10권을 넘지 않는다").isEqualTo(LIMIT);
		assertThat(run.successes()).isEqualTo(expectedSuccesses);
		assertThat(run.limitExceeded()).isEqualTo(REQUESTS - expectedSuccesses);
		assertThat(readingWithoutCycle(memberId)).isZero();
	}

	// --- 시나리오 ---

	@Test
	void 시나리오1_READING_9권에서_서로_다른_책_100권을_동시에_READING으로_담으면_1권만_성공한다() throws Exception {
		Long me = member("limit-add-9");
		readingBooks(me, 919000001L, 9);
		List<Callable<Object>> tasks = new ArrayList<>();
		for (int i = 0; i < REQUESTS; i++) {
			long itemId = 919100001L + i;
			book(itemId);
			tasks.add(addReading(me, itemId));
		}

		Run run = runConcurrently(tasks);

		assertLimitKept("1-add-9+100", run, me, 1);
	}

	@Test
	void 시나리오2_READING_0권에서_100권을_동시에_READING으로_담으면_10권만_성공한다() throws Exception {
		Long me = member("limit-add-0");
		List<Callable<Object>> tasks = new ArrayList<>();
		for (int i = 0; i < REQUESTS; i++) {
			long itemId = 919200001L + i;
			book(itemId);
			tasks.add(addReading(me, itemId));
		}

		Run run = runConcurrently(tasks);

		assertLimitKept("2-add-0+100", run, me, LIMIT);
	}

	/**
	 * READING 9권에서 시작한다. 0권에서 시작하면 커넥션 풀(10)과 제한(10)이 같아, 락이 없어도 첫 10개가 "0권"을 보고 성공해
	 * 정확히 10이 되는 경우가 많아 락이 빠진 것을 잡지 못한다 (재현 기록 참고).
	 */
	@Test
	void 시나리오3_READING_9권에서_WISH와_PAUSED_100권을_동시에_READING으로_바꾸면_1권만_성공한다() throws Exception {
		Long me = member("limit-patch-9");
		readingBooks(me, 919290001L, 9);
		List<Callable<Object>> tasks = new ArrayList<>();
		for (int i = 0; i < REQUESTS; i++) {
			// 4권 중 1권은 PAUSED (회독 있음), 나머지는 WISH
			long userBookId = userBook(me, 919300001L + i, (i % 4 == 0) ? "PAUSED" : "WISH");
			tasks.add(changeToReading(me, userBookId));
		}

		Run run = runConcurrently(tasks);

		assertLimitKept("3-patch-9+100", run, me, 1);
		// 거절된 WISH는 회독이 생기지 않고(롤백), WISH가 아닌 항목은 회독이 정확히 1개다
		assertThat(jdbcTemplate.queryForObject("SELECT COUNT(*) FROM reading_cycle WHERE user_id = ?", Integer.class, me))
			.isEqualTo(jdbcTemplate.queryForObject(
					"SELECT COUNT(*) FROM user_book WHERE user_id = ? AND status <> 'WISH'", Integer.class, me));
	}

	@Test
	void 시나리오4_담기_50개와_상태_변경_50개를_섞어_동시에_보내도_READING은_10권이다() throws Exception {
		Long me = member("limit-mixed");
		List<Callable<Object>> tasks = new ArrayList<>();
		for (int i = 0; i < REQUESTS / 2; i++) {
			long addItemId = 919400001L + i;
			book(addItemId);
			tasks.add(addReading(me, addItemId));
			long userBookId = userBook(me, 919450001L + i, (i % 2 == 0) ? "PAUSED" : "WISH");
			tasks.add(changeToReading(me, userBookId));
		}

		Run run = runConcurrently(tasks);

		assertLimitKept("4-mixed-0+50+50", run, me, LIMIT);
	}

	@Test
	void 다른_사용자_2명이_동시에_각자_50권씩_담으면_각자_10권까지_성공한다() throws Exception {
		Long first = member("limit-user-1");
		Long second = member("limit-user-2");
		List<Callable<Object>> tasks = new ArrayList<>();
		for (int i = 0; i < REQUESTS / 2; i++) {
			long firstItemId = 919500001L + i;
			long secondItemId = 919550001L + i;
			book(firstItemId);
			book(secondItemId);
			tasks.add(addReading(first, firstItemId));
			tasks.add(addReading(second, secondItemId));
		}

		Run run = runConcurrently(tasks);

		report("5-two-users-50+50", run, readingCount(first) + readingCount(second));
		assertThat(run.others()).isEmpty();
		assertThat(readingCount(first)).isEqualTo(LIMIT);
		assertThat(readingCount(second)).isEqualTo(LIMIT);
		assertThat(run.successes()).isEqualTo(2L * LIMIT);
	}

	/**
	 * 사용자 단위 락인지 결정적으로 확인한다: A의 users 행을 다른 트랜잭션이 잡고 있는 동안 B의 READING 담기는 바로 끝나고,
	 * A의 담기는 그 락이 풀릴 때까지 끝나지 않는다.
	 */
	@Test
	void 한_사용자의_락은_다른_사용자를_막지_않고_같은_사용자의_READING_진입만_기다리게_한다() throws Exception {
		Long a = member("limit-lock-a");
		Long b = member("limit-lock-b");
		book(919600001L);
		book(919600002L);
		ExecutorService executor = Executors.newFixedThreadPool(3);
		CountDownLatch locked = new CountDownLatch(1);
		CountDownLatch release = new CountDownLatch(1);
		try {
			Future<?> holder = executor.submit(() -> new TransactionTemplate(transactionManager).executeWithoutResult(tx -> {
				jdbcTemplate.queryForObject("SELECT id FROM users WHERE id = ? FOR UPDATE", Long.class, a);
				locked.countDown();
				try {
					release.await(30, TimeUnit.SECONDS);
				}
				catch (InterruptedException e) {
					Thread.currentThread().interrupt();
				}
			}));
			assertThat(locked.await(10, TimeUnit.SECONDS)).isTrue();

			Future<Object> other = executor.submit(addReading(b, 919600002L));
			assertThat(other.get(5, TimeUnit.SECONDS)).as("다른 사용자는 기다리지 않는다")
				.isInstanceOf(UserBookService.Added.class);

			Future<Object> same = executor.submit(addReading(a, 919600001L));
			assertThatThrownBy(() -> same.get(1, TimeUnit.SECONDS)).as("같은 사용자는 락이 풀릴 때까지 기다린다")
				.isInstanceOf(TimeoutException.class);

			release.countDown();
			holder.get(10, TimeUnit.SECONDS);
			assertThat(same.get(10, TimeUnit.SECONDS)).isInstanceOf(UserBookService.Added.class);
		}
		finally {
			release.countDown();
			executor.shutdownNow();
		}
	}

}
