package com.bookshelf.calendar.domain.reading;

import static org.assertj.core.api.Assertions.assertThat;

import com.bookshelf.calendar.TestcontainersConfiguration;
import com.bookshelf.calendar.common.error.BusinessException;
import com.bookshelf.calendar.common.error.ErrorCode;
import com.bookshelf.calendar.domain.member.Member;
import com.bookshelf.calendar.domain.member.MemberRepository;
import com.bookshelf.calendar.domain.userbook.FinishedDateService;
import com.bookshelf.calendar.domain.userbook.UserBookDeleteService;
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
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.simple.SimpleJdbcInsert;
import org.springframework.test.context.bean.override.mockito.MockitoBean;

/**
 * 날짜 고치기(#159)의 동시 요청 (실제 MySQL, Testcontainers). 어느 순서로 끝나도 "기록 날짜 ≤ 완독 시점"이 지켜지고,
 * 허용한 결과 외의 예외(데드락·중복 키 → 500)가 없어야 한다. 구성은 다른 동시성 테스트와 같게 두어 컨텍스트를 공유한다.
 */
@SpringBootTest
@Import(TestcontainersConfiguration.class)
class DateEditConcurrencyTest {

	private static final int ROUNDS = 20;

	private static final LocalDate DAY = LocalDate.of(2026, 11, 25);

	@Autowired
	ReadingLogService readingLogService;

	@Autowired
	FinishedDateService finishedDateService;

	@Autowired
	UserBookDeleteService userBookDeleteService;

	@Autowired
	MemberRepository memberRepository;

	@Autowired
	JdbcTemplate jdbcTemplate;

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

	private static final ReadingLogService.Content EMPTY = new ReadingLogService.Content(null, null, null);

	private Callable<Object> finishOn(Long memberId, long userBookId, LocalDate date) {
		return () -> finishedDateService.change(memberId, userBookId, 1, FinishedOn.ofDay(date));
	}

	private Callable<Object> addOn(Long memberId, long userBookId, LocalDate date) {
		return () -> readingLogService.addToFinished(memberId, userBookId, 1, date, EMPTY);
	}

	private long log(long cycleId, Long memberId, LocalDate readDate) {
		return insert("reading_log", Map.of("cycle_id", cycleId, "user_id", memberId, "read_date", readDate));
	}

	/** 완독일보다 늦은 기록 수. 0이어야 한다 */
	private int logsAfterFinish(long cycleId) {
		return count("SELECT COUNT(*) FROM reading_log l JOIN reading_cycle c ON c.id = l.cycle_id "
				+ "WHERE c.id = ? AND l.read_date > c.finished_at", cycleId);
	}

	private static long successes(List<Object> results) {
		return results.stream().filter(r -> !isFailure(r)).count();
	}

	private static boolean isFailure(Object result) {
		return result instanceof Throwable;
	}

	private static boolean hasCode(Object result, ErrorCode code) {
		return result instanceof BusinessException be && be.getErrorCode() == code;
	}

	/** 성공도 아니고 허용한 BusinessException도 아닌 결과 (500으로 이어짐) */
	private static List<Object> unexpected(List<Object> results, ErrorCode... allowed) {
		return results.stream().filter(DateEditConcurrencyTest::isFailure).filter(r -> {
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

	/** 결과 요약 한 줄 (락 없음/있음 비교용. build/test-results의 system-out에 남는다) */
	private static void report(String scenario, int round, List<Object> results, String state,
			ErrorCode... allowed) {
		List<Object> unexpected = unexpected(results, allowed);
		System.out.printf("[log] scenario=%s round=%d results=%s unexpected=%d state=%s%s%n", scenario, round,
				results.stream().map(DateEditConcurrencyTest::label).toList(), unexpected.size(), state,
				unexpected.isEmpty() ? ""
						: " unexpectedTypes="
								+ unexpected.stream().map(r -> r.getClass().getSimpleName()).distinct().toList());
	}

	private static String label(Object result) {
		if (result instanceof BusinessException be) {
			return be.getErrorCode().getCode();
		}
		if (result instanceof Throwable t) {
			return t.getClass().getSimpleName();
		}
		return "OK";
	}

	// --- 시나리오 ---

	@Test
	void 완독일을_앞당기는_동안_더_늦은_날을_추가하면_하나만_성공한다() throws Exception {
		for (int round = 0; round < ROUNDS; round++) {
			Long me = member("date-add-" + round);
			long id = userBook(me, 927000000L + round, "DONE");
			long cycleId = cycle(id, me, 1, DAY);

			List<Object> results = runConcurrently(
					List.of(finishOn(me, id, DAY.minusDays(5)), addOn(me, id, DAY.minusDays(1))));
			ErrorCode[] allowed = { ErrorCode.FINISH_BEFORE_LAST_LOG, ErrorCode.READ_DATE_AFTER_FINISH };
			report("finish+add", round, results, "after=" + logsAfterFinish(cycleId), allowed);

			assertThat(unexpected(results, allowed)).as("round %d", round).isEmpty();
			assertThat(successes(results)).as("round %d", round).isEqualTo(1);
			assertThat(logsAfterFinish(cycleId)).as("round %d", round).isZero();
		}
	}

	@Test
	void 완독일을_앞당기는_동안_기록을_더_늦은_날로_옮기면_하나만_성공한다() throws Exception {
		for (int round = 0; round < ROUNDS; round++) {
			Long me = member("date-move-" + round);
			long id = userBook(me, 927100000L + round, "DONE");
			long cycleId = cycle(id, me, 1, DAY);
			long logId = log(cycleId, me, DAY.minusDays(10));

			List<Object> results = runConcurrently(List.of(finishOn(me, id, DAY.minusDays(5)),
					() -> readingLogService.update(me, logId, DAY.minusDays(1), EMPTY)));
			ErrorCode[] allowed = { ErrorCode.FINISH_BEFORE_LAST_LOG, ErrorCode.READ_DATE_AFTER_FINISH };
			report("finish+move", round, results, "after=" + logsAfterFinish(cycleId), allowed);

			assertThat(unexpected(results, allowed)).as("round %d", round).isEmpty();
			assertThat(successes(results)).as("round %d", round).isEqualTo(1);
			assertThat(logsAfterFinish(cycleId)).as("round %d", round).isZero();
		}
	}

	@Test
	void 같은_날을_동시에_추가하고_옮겨도_그날_기록은_하나다() throws Exception {
		for (int round = 0; round < ROUNDS; round++) {
			Long me = member("date-same-" + round);
			long id = userBook(me, 927200000L + round, "DONE");
			long cycleId = cycle(id, me, 1, DAY);
			long logId = log(cycleId, me, DAY.minusDays(10));
			LocalDate target = DAY.minusDays(3);

			List<Object> results = runConcurrently(List.of(addOn(me, id, target), addOn(me, id, target),
					() -> readingLogService.update(me, logId, target, EMPTY)));
			int rows = count("SELECT COUNT(*) FROM reading_log WHERE cycle_id = ? AND read_date = ?", cycleId, target);
			report("same-day", round, results, "rows=" + rows, ErrorCode.LOG_ALREADY_EXISTS);

			assertThat(unexpected(results, ErrorCode.LOG_ALREADY_EXISTS)).as("round %d", round).isEmpty();
			assertThat(successes(results)).as("round %d", round).isEqualTo(1);
			assertThat(rows).as("round %d", round).isEqualTo(1);
		}
	}

	@Test
	void 서재에서_빼는_동안_날짜를_고치고_추가해도_남는_행과_500이_없다() throws Exception {
		for (int round = 0; round < ROUNDS; round++) {
			Long me = member("date-delete-" + round);
			long id = userBook(me, 927300000L + round, "DONE");
			long cycleId = cycle(id, me, 1, DAY);
			long logId = log(cycleId, me, DAY.minusDays(10));

			List<Object> results = runConcurrently(List.of(() -> {
				userBookDeleteService.delete(me, id);
				return "deleted";
			}, finishOn(me, id, DAY.minusDays(5)), addOn(me, id, DAY.minusDays(6)),
					() -> readingLogService.update(me, logId, DAY.minusDays(7), EMPTY)));
			int rows = count("SELECT COUNT(*) FROM reading_log WHERE user_id = ?", me)
					+ count("SELECT COUNT(*) FROM reading_cycle WHERE user_id = ?", me);
			report("delete+edit", round, results, "rows=" + rows, ErrorCode.NOT_FOUND);

			assertThat(unexpected(results, ErrorCode.NOT_FOUND)).as("round %d", round).isEmpty();
			assertThat(isFailure(results.get(0))).as("round %d", round).isFalse();
			assertThat(rows).as("round %d", round).isZero();
		}
	}

}
