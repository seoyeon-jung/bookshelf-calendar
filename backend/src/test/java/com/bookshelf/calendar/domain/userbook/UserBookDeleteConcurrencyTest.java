package com.bookshelf.calendar.domain.userbook;

import static org.assertj.core.api.Assertions.assertThat;

import com.bookshelf.calendar.TestcontainersConfiguration;
import com.bookshelf.calendar.common.error.BusinessException;
import com.bookshelf.calendar.common.error.ErrorCode;
import com.bookshelf.calendar.domain.member.Member;
import com.bookshelf.calendar.domain.member.MemberRepository;
import com.bookshelf.calendar.domain.reading.ReadingLogService;
import com.bookshelf.calendar.external.booksearch.BookSearchClient;
import java.time.Clock;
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
import org.assertj.core.api.SoftAssertions;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.simple.SimpleJdbcInsert;
import org.springframework.test.context.bean.override.mockito.MockitoBean;

/**
 * 서재 삭제(#28)와 다른 요청의 동시 실행 (실제 MySQL 8.4, Testcontainers). 두 요청을 CountDownLatch로 같은 순간에 출발시키고
 * 라운드마다 새 사용자로 ROUNDS번 반복한다. 모든 시나리오에서 "허용된 결과 외의 예외(데드락·FK 위반·0행 UPDATE → 500)가 없다"를
 * 반드시 단언한다. 실패해도 모든 라운드를 끝까지 돌리고(SoftAssertions) 마지막에 모아 보고해, 락 유무별 실패율을 비교할 수 있다.
 * 삭제가 먼저 끝나면 뒤 요청은 404(NOT_FOUND), 뒤에 끝나면 앞 요청이 만든 회독·기록까지 지워진다.
 * <ul>
 * <li>a. 삭제 + 같은 책 기록 POST: 삭제는 항상 성공, 기록은 성공 또는 404. 끝나면 그 사용자의 서재·회독·기록이 0 (고아 기록 없음)</li>
 * <li>b. 삭제 + 같은 책 기록 PATCH: 수정은 성공 또는 404</li>
 * <li>c. 삭제 + 같은 책 READING → DONE (회독 finished_at = FK 인덱스 컬럼 UPDATE)</li>
 * <li>d. 삭제 + 같은 책 재독 (DONE → READING, 회독 INSERT)</li>
 * <li>e. 삭제 2번: 성공 정확히 1, 나머지 404</li>
 * <li>f. 삭제 + 같은 itemId 담기(WISH): 담기는 성공 또는 409 ALREADY_IN_SHELF</li>
 * </ul>
 * 2개 스레드라 커넥션 풀(10)이 결과를 가리지 않는다. 테스트 구성(@MockitoBean BookSearchClient 하나)은 다른 동시성 테스트와 같게
 * 두어 컨텍스트를 공유한다. itemId는 927xxxxxx를 쓴다 (f는 이미 DB에 있는 책이라 YES24 스텁이 필요 없다).
 */
@SpringBootTest
@Import(TestcontainersConfiguration.class)
class UserBookDeleteConcurrencyTest {

	private static final int ROUNDS = 20;

	@Autowired
	UserBookDeleteService userBookDeleteService;

	@Autowired
	ReadingLogService readingLogService;

	@Autowired
	UserBookStatusService userBookStatusService;

	@Autowired
	UserBookService userBookService;

	@Autowired
	MemberRepository memberRepository;

	@Autowired
	JdbcTemplate jdbcTemplate;

	@Autowired
	Clock clock;

	@MockitoBean
	BookSearchClient bookSearchClient;

	@AfterEach
	void cleanUp() {
		// FK 순서: reading_log -> reading_cycle -> user_book -> book -> users
		jdbcTemplate.update("DELETE FROM reading_log");
		jdbcTemplate.update("DELETE FROM reading_cycle");
		jdbcTemplate.update("DELETE FROM user_book");
		jdbcTemplate.update("DELETE FROM book");
		memberRepository.deleteAllInBatch();
	}

	// --- 도우미 ---

	private Long member(String oauthId) {
		return memberRepository.save(Member.create("독자", "KAKAO", oauthId)).getId();
	}

	private long insert(String table, Map<String, Object> values) {
		return new SimpleJdbcInsert(jdbcTemplate).withTableName(table)
			.usingGeneratedKeyColumns("id")
			.executeAndReturnKey(values)
			.longValue();
	}

	private long userBook(Long memberId, long itemId, String status) {
		long bookId = insert("book", Map.of("source", "YES24", "isbn13", "978" + String.format("%010d", itemId),
				"yes24_item_id", itemId, "created_at", LocalDateTime.of(2026, 1, 1, 0, 0)));
		return insert("user_book", Map.of("user_id", memberId, "book_id", bookId, "status", status, "created_at",
				LocalDateTime.of(2026, 11, 1, 0, 0)));
	}

	private long cycle(long userBookId, Long memberId, int cycleNo, LocalDate finishedAt) {
		Map<String, Object> values = new HashMap<>();
		values.put("user_book_id", userBookId);
		values.put("user_id", memberId);
		values.put("cycle_no", cycleNo);
		values.put("started_at", LocalDate.of(2026, 11, 3));
		values.put("finished_at", finishedAt);
		values.put("finished_precision", (finishedAt == null) ? null : "DAY");
		return insert("reading_cycle", values);
	}

	private long log(long cycleId, Long memberId, LocalDate readDate) {
		return insert("reading_log", Map.of("cycle_id", cycleId, "user_id", memberId, "read_date", readDate,
				"end_page", 10));
	}

	/** 기록 3개(11/10~11/12)가 붙은 회독 1을 가진 책. 회독 id를 [0]에, 서재 항목 id를 [1]에 */
	private long[] bookWithLogs(Long memberId, long itemId, String status, LocalDate finishedAt) {
		long id = userBook(memberId, itemId, status);
		long cycleId = cycle(id, memberId, 1, finishedAt);
		for (int i = 0; i < 3; i++) {
			log(cycleId, memberId, LocalDate.of(2026, 11, 10).plusDays(i));
		}
		return new long[] { cycleId, id };
	}

	private Callable<Object> deleteOf(Long memberId, long userBookId) {
		return () -> {
			userBookDeleteService.delete(memberId, userBookId);
			return "DELETED";
		};
	}

	/**
	 * 삭제와 상대 요청을 라운드마다 다른 시차로 출발시킨다. 같은 순간에 출발시키면 매번 비슷한 순서로만 끝나서(예: 삭제가 항상 먼저)
	 * "상대가 먼저 커밋", "상대가 읽은 뒤 삭제가 끼어듦" 같은 순서가 잘 나오지 않는다. 짝수 라운드는 삭제를 0~1.8ms(200µs 간격),
	 * 홀수 라운드는 상대를 0~9ms(1ms 간격) 늦춘다. 삭제는 락·회독 조회 뒤에야 기록을 지우므로 상대 쪽 지연 폭을 더 크게 둔다.
	 * 바쁜 대기를 쓴다 (sleep은 ms 단위라 거칠다).
	 */
	private static List<Callable<Object>> staggered(int round, Callable<Object> delete, Callable<Object> other) {
		long step = (round / 2) % 10;
		return (round % 2 == 0) ? List.of(delayed(delete, step * 200L), other)
				: List.of(delete, delayed(other, step * 1_000L));
	}

	private static Callable<Object> delayed(Callable<Object> task, long micros) {
		return () -> {
			long until = System.nanoTime() + micros * 1_000;
			while (System.nanoTime() < until) {
				Thread.onSpinWait();
			}
			return task.call();
		};
	}

	/** 결과: 성공이면 반환값, 실패면 그 예외 */
	private List<Object> runConcurrently(List<Callable<Object>> tasks) throws Exception {
		int threads = tasks.size();
		ExecutorService executor = Executors.newFixedThreadPool(threads);
		CountDownLatch ready = new CountDownLatch(threads);
		CountDownLatch start = new CountDownLatch(1);
		List<Future<Object>> futures = new ArrayList<>();
		try {
			for (Callable<Object> task : tasks) {
				futures.add(executor.submit(() -> {
					ready.countDown();
					start.await();
					return task.call();
				}));
			}
			assertThat(ready.await(10, TimeUnit.SECONDS)).isTrue();
			start.countDown();

			List<Object> results = new ArrayList<>();
			for (Future<Object> future : futures) {
				try {
					results.add(future.get(60, TimeUnit.SECONDS));
				}
				catch (ExecutionException e) {
					results.add(e.getCause());
				}
			}
			return results;
		}
		finally {
			executor.shutdownNow();
		}
	}

	private static boolean isFailure(Object result) {
		return result instanceof Throwable;
	}

	private static boolean hasCode(Object result, ErrorCode code) {
		return result instanceof BusinessException be && be.getErrorCode() == code;
	}

	/** 성공도 아니고 허용한 BusinessException도 아닌 결과 (500으로 이어짐) */
	private static List<Object> unexpected(List<Object> results, ErrorCode... allowed) {
		return results.stream().filter(UserBookDeleteConcurrencyTest::isFailure).filter(r -> {
			for (ErrorCode code : allowed) {
				if (hasCode(r, code)) {
					return false;
				}
			}
			return true;
		}).toList();
	}

	private int count(String sql, Object... args) {
		return jdbcTemplate.queryForObject(sql, Integer.class, args);
	}

	/** 그 사용자의 서재·회독·기록 행 수 */
	private String leftovers(Long memberId) {
		return "userBooks=" + count("SELECT COUNT(*) FROM user_book WHERE user_id = ?", memberId) + " cycles="
				+ count("SELECT COUNT(*) FROM reading_cycle WHERE user_id = ?", memberId) + " logs="
				+ count("SELECT COUNT(*) FROM reading_log WHERE user_id = ?", memberId);
	}

	private void assertAllGone(SoftAssertions soft, Long memberId, int round) {
		soft.assertThat(leftovers(memberId)).as("round %d: 서재·회독·기록이 모두 지워져야 한다 (고아 기록 없음)", round)
			.isEqualTo("userBooks=0 cycles=0 logs=0");
	}

	/** 결과 요약 한 줄 (락 없음/있음 비교용. build/test-results의 system-out에 남는다) */
	private static void report(String scenario, int round, List<Object> results, String state,
			ErrorCode... allowed) {
		List<Object> unexpected = unexpected(results, allowed);
		System.out.printf("[del] scenario=%s round=%d results=%s unexpected=%d state=%s%s%n", scenario, round,
				results.stream().map(UserBookDeleteConcurrencyTest::label).toList(), unexpected.size(), state,
				unexpected.isEmpty() ? ""
						: " unexpectedTypes="
								+ unexpected.stream().map(UserBookDeleteConcurrencyTest::detail).distinct().toList());
	}

	private static String label(Object result) {
		if (result instanceof BusinessException be) {
			return be.getErrorCode().getCode();
		}
		if (result instanceof Throwable t) {
			return t.getClass().getSimpleName();
		}
		return (result instanceof String text) ? text : "OK";
	}

	/** 예외 종류 + 가장 안쪽 원인 메시지 앞부분 (데드락·FK 위반·0행 UPDATE 구분용) */
	private static String detail(Object result) {
		Throwable t = (Throwable) result;
		Throwable root = t;
		while (root.getCause() != null && root.getCause() != root) {
			root = root.getCause();
		}
		String message = String.valueOf(root.getMessage());
		return t.getClass().getSimpleName() + "/" + root.getClass().getSimpleName() + ": "
				+ message.substring(0, Math.min(90, message.length()));
	}

	// --- 시나리오 ---

	@Test
	void a_삭제와_같은_책_기록하기가_동시에_와도_500과_고아_기록이_없다() throws Exception {
		SoftAssertions soft = new SoftAssertions();
		for (int round = 0; round < ROUNDS; round++) {
			Long me = member("del-log-" + round);
			long[] book = bookWithLogs(me, 927000000L + round, "READING", null);
			LocalDate today = LocalDate.now(clock);

			List<Object> results = runConcurrently(staggered(round, deleteOf(me, book[1]),
					() -> readingLogService.create(me, book[1], today, new ReadingLogService.Content(null, 50, null))));
			report("delete+log", round, results, leftovers(me), ErrorCode.NOT_FOUND);

			soft.assertThat(unexpected(results, ErrorCode.NOT_FOUND)).as("round %d: 500으로 이어지는 예외가 없어야 한다", round)
				.isEmpty();
			soft.assertThat(results.get(0)).as("round %d: 삭제는 항상 성공", round).isEqualTo("DELETED");
			assertAllGone(soft, me, round);
		}
		soft.assertAll();
	}

	@Test
	void b_삭제와_같은_책_기록_수정이_동시에_와도_수정은_성공_또는_404다() throws Exception {
		SoftAssertions soft = new SoftAssertions();
		for (int round = 0; round < ROUNDS; round++) {
			Long me = member("del-patch-" + round);
			long[] book = bookWithLogs(me, 927100000L + round, "READING", null);
			long logId = jdbcTemplate.queryForObject("SELECT MIN(id) FROM reading_log WHERE cycle_id = ?", Long.class,
					book[0]);

			List<Object> results = runConcurrently(staggered(round, deleteOf(me, book[1]),
					() -> readingLogService.update(me, logId, new ReadingLogService.Content(1, 80, "수정"))));
			report("delete+patch", round, results, leftovers(me), ErrorCode.NOT_FOUND);

			soft.assertThat(unexpected(results, ErrorCode.NOT_FOUND)).as("round %d: 500으로 이어지는 예외가 없어야 한다", round)
				.isEmpty();
			soft.assertThat(results.get(0)).as("round %d: 삭제는 항상 성공", round).isEqualTo("DELETED");
			assertAllGone(soft, me, round);
		}
		soft.assertAll();
	}

	@Test
	void c_삭제와_같은_책_완독이_동시에_와도_완독은_성공_또는_404다() throws Exception {
		SoftAssertions soft = new SoftAssertions();
		for (int round = 0; round < ROUNDS; round++) {
			Long me = member("del-done-" + round);
			long[] book = bookWithLogs(me, 927200000L + round, "READING", null);

			List<Object> results = runConcurrently(staggered(round, deleteOf(me, book[1]),
					() -> userBookStatusService.changeStatus(me, book[1], UserBookStatus.DONE)));
			report("delete+done", round, results, leftovers(me), ErrorCode.NOT_FOUND);

			soft.assertThat(unexpected(results, ErrorCode.NOT_FOUND)).as("round %d: 500으로 이어지는 예외가 없어야 한다", round)
				.isEmpty();
			soft.assertThat(results.get(0)).as("round %d: 삭제는 항상 성공", round).isEqualTo("DELETED");
			assertAllGone(soft, me, round);
		}
		soft.assertAll();
	}

	@Test
	void d_삭제와_같은_책_재독이_동시에_와도_재독은_성공_또는_404이고_새_회독까지_지워진다() throws Exception {
		SoftAssertions soft = new SoftAssertions();
		for (int round = 0; round < ROUNDS; round++) {
			Long me = member("del-reread-" + round);
			long[] book = bookWithLogs(me, 927300000L + round, "DONE", LocalDate.of(2026, 11, 20));

			List<Object> results = runConcurrently(
					staggered(round, deleteOf(me, book[1]), () -> userBookStatusService.reread(me, book[1])));
			report("delete+reread", round, results, leftovers(me), ErrorCode.NOT_FOUND);

			soft.assertThat(unexpected(results, ErrorCode.NOT_FOUND)).as("round %d: 500으로 이어지는 예외가 없어야 한다", round)
				.isEmpty();
			soft.assertThat(results.get(0)).as("round %d: 삭제는 항상 성공", round).isEqualTo("DELETED");
			assertAllGone(soft, me, round);
		}
		soft.assertAll();
	}

	@Test
	void e_같은_책을_동시에_2번_지우면_성공_1과_404_1이다() throws Exception {
		SoftAssertions soft = new SoftAssertions();
		for (int round = 0; round < ROUNDS; round++) {
			Long me = member("del-twice-" + round);
			long[] book = bookWithLogs(me, 927400000L + round, "READING", null);

			List<Object> results = runConcurrently(List.of(deleteOf(me, book[1]), deleteOf(me, book[1])));
			report("delete+delete", round, results, leftovers(me), ErrorCode.NOT_FOUND);

			soft.assertThat(unexpected(results, ErrorCode.NOT_FOUND)).as("round %d: 500으로 이어지는 예외가 없어야 한다", round)
				.isEmpty();
			soft.assertThat(results.stream().filter("DELETED"::equals).count()).as("round %d: 성공은 정확히 1", round)
				.isEqualTo(1);
			soft.assertThat(results.stream().filter(r -> hasCode(r, ErrorCode.NOT_FOUND)).count()).as("round %d", round)
				.isEqualTo(1);
			assertAllGone(soft, me, round);
		}
		soft.assertAll();
	}

	@Test
	void f_삭제와_같은_itemId_담기가_동시에_와도_담기는_성공_또는_409다() throws Exception {
		SoftAssertions soft = new SoftAssertions();
		for (int round = 0; round < ROUNDS; round++) {
			Long me = member("del-add-" + round);
			long itemId = 927500000L + round;
			long[] book = bookWithLogs(me, itemId, "READING", null);

			List<Object> results = runConcurrently(staggered(round, deleteOf(me, book[1]),
					() -> userBookService.addYes24Book(me, itemId, UserBookStatus.WISH)));
			int userBooks = count("SELECT COUNT(*) FROM user_book WHERE user_id = ?", me);
			report("delete+add", round, results, leftovers(me), ErrorCode.ALREADY_IN_SHELF);

			soft.assertThat(unexpected(results, ErrorCode.ALREADY_IN_SHELF))
				.as("round %d: 500으로 이어지는 예외가 없어야 한다", round)
				.isEmpty();
			soft.assertThat(results.get(0)).as("round %d: 삭제는 항상 성공", round).isEqualTo("DELETED");
			boolean added = !isFailure(results.get(1));
			soft.assertThat(userBooks).as("round %d: 담기가 성공했을 때만 새 항목 1개", round).isEqualTo(added ? 1 : 0);
			soft.assertThat(count("SELECT COUNT(*) FROM user_book WHERE id = ?", book[1])).as("round %d", round).isZero();
			soft.assertThat(count("SELECT COUNT(*) FROM reading_cycle WHERE user_id = ?", me)).as("round %d", round).isZero();
			soft.assertThat(count("SELECT COUNT(*) FROM reading_log WHERE user_id = ?", me)).as("round %d", round).isZero();
			soft.assertThat(count("SELECT COUNT(*) FROM book WHERE yes24_item_id = ?", itemId)).as("round %d", round)
				.isEqualTo(1);
		}
		soft.assertAll();
	}

}
