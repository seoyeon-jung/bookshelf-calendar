package com.bookshelf.calendar.domain.reading;

import static org.assertj.core.api.Assertions.assertThat;

import com.bookshelf.calendar.TestcontainersConfiguration;
import com.bookshelf.calendar.common.error.BusinessException;
import com.bookshelf.calendar.common.error.ErrorCode;
import com.bookshelf.calendar.domain.member.Member;
import com.bookshelf.calendar.domain.member.MemberRepository;
import com.bookshelf.calendar.domain.userbook.UserBookStatus;
import com.bookshelf.calendar.domain.userbook.UserBookStatusService;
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
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.simple.SimpleJdbcInsert;
import org.springframework.test.context.bean.override.mockito.MockitoBean;

/**
 * 하루 기록(#27)의 동시 요청 (실제 MySQL 8.4, Testcontainers). 두 요청을 CountDownLatch로 같은 순간에 출발시키고 ROUNDS번 반복한다.
 * 모든 시나리오에서 "허용된 결과 외의 예외(중복 키·데드락 → 500)가 없다"를 반드시 단언한다.
 * <ul>
 * <li>같은 날 POST 2번: 성공 1 + 409 LOG_ALREADY_EXISTS 1, DB 1행</li>
 * <li>PAUSED 책에 기록 + 같은 책 PAUSED → READING: users 락 없이 user_book만 잠그면 기록 INSERT의 FK 공유락(users)과
 * 상태 변경의 users 쓰기 락이 엇갈려 데드락이 날 수 있다</li>
 * <li>DONE 책에 기록 + 재독: 기록은 409이거나, 재독 뒤 회독 2에 붙는다. 회독 1에는 새 기록이 없다</li>
 * <li>READING 책에 기록 + 같은 책 DONE: 기록이 먼저면 회독 1에 붙고, 늦으면 409</li>
 * <li>같은 회독에 기록(endPage) + 다른 날 기록 수정(endPage): current_page는 둘 중 큰 값</li>
 * <li>기록 수정으로 current_page 상승 + 완독: 완독 UPDATE가 옛 current_page로 덮어쓰지 않는다 (ReadingCycle @DynamicUpdate)</li>
 * <li>(#94) 같은 책에 완독 기록 2건: 성공 1 + 409 1, 완독일 = 남은 기록 날짜</li>
 * <li>(#94) 완독 기록 + 잠시 멈춤 전환: 어느 순서든 끝은 DONE, 데드락 없음</li>
 * </ul>
 * 테스트 구성(@MockitoBean BookSearchClient 하나)은 다른 동시성 테스트와 같게 두어 컨텍스트를 공유한다.
 */
@SpringBootTest
@Import(TestcontainersConfiguration.class)
class ReadingLogConcurrencyTest {

	private static final int ROUNDS = 20;

	private static final LocalDate DAY = LocalDate.of(2026, 11, 25);

	@Autowired
	ReadingLogService readingLogService;

	@Autowired
	UserBookStatusService userBookStatusService;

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

	private Callable<Object> logOn(Long memberId, long userBookId, LocalDate readDate, Integer endPage) {
		return () -> readingLogService.create(memberId, userBookId, readDate,
				new ReadingLogService.Content(null, endPage, null));
	}

	private static boolean isFailure(Object result) {
		return result instanceof Throwable;
	}

	private static boolean hasCode(Object result, ErrorCode code) {
		return result instanceof BusinessException be && be.getErrorCode() == code;
	}

	/** 성공도 아니고 허용한 BusinessException도 아닌 결과 (500으로 이어짐) */
	private static List<Object> unexpected(List<Object> results, ErrorCode... allowed) {
		return results.stream().filter(ReadingLogConcurrencyTest::isFailure).filter(r -> {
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
				results.stream().map(ReadingLogConcurrencyTest::label).toList(), unexpected.size(), state,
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
	void 같은_날_동시에_2번_기록하면_성공_1과_409_1이고_DB에는_1행이다() throws Exception {
		for (int round = 0; round < ROUNDS; round++) {
			Long me = member("log-same-day-" + round);
			long id = userBook(me, 925000000L + round, "READING");
			long cycleId = cycle(id, me, 1, null);

			List<Object> results = runConcurrently(List.of(logOn(me, id, DAY, null), logOn(me, id, DAY, null)));
			int rows = count("SELECT COUNT(*) FROM reading_log WHERE cycle_id = ?", cycleId);
			report("same-day", round, results, "rows=" + rows, ErrorCode.LOG_ALREADY_EXISTS);

			assertThat(unexpected(results, ErrorCode.LOG_ALREADY_EXISTS))
				.as("round %d: 예상하지 못한 예외(500으로 이어짐)가 없어야 한다", round)
				.isEmpty();
			assertThat(results.stream().filter(r -> !isFailure(r)).count()).as("round %d", round).isEqualTo(1);
			assertThat(rows).as("round %d", round).isEqualTo(1);
		}
	}

	@Test
	void PAUSED_책에_기록과_READING_전환이_동시에_와도_둘_다_성공한다() throws Exception {
		for (int round = 0; round < ROUNDS; round++) {
			Long me = member("log-resume-" + round);
			long id = userBook(me, 925100000L + round, "PAUSED");
			long cycleId = cycle(id, me, 1, null);

			List<Object> results = runConcurrently(List.of(logOn(me, id, DAY, null),
					() -> userBookStatusService.changeStatus(me, id, UserBookStatus.READING)));
			int rows = count("SELECT COUNT(*) FROM reading_log WHERE cycle_id = ?", cycleId);
			report("log+resume", round, results, "rows=" + rows);

			assertThat(unexpected(results)).as("round %d: 데드락 등 예외가 없어야 한다", round).isEmpty();
			assertThat(rows).as("round %d", round).isEqualTo(1);
			assertThat(jdbcTemplate.queryForObject("SELECT status FROM user_book WHERE id = ?", String.class, id))
				.as("round %d", round)
				.isEqualTo("READING");
		}
	}

	@Test
	void DONE_책에_기록과_재독이_동시에_오면_기록은_409이거나_회독_2에_붙는다() throws Exception {
		for (int round = 0; round < ROUNDS; round++) {
			Long me = member("log-reread-" + round);
			long id = userBook(me, 925200000L + round, "DONE");
			long first = cycle(id, me, 1, LocalDate.of(2026, 11, 20));

			LocalDate today = LocalDate.now(clock);
			List<Object> results = runConcurrently(
					List.of(logOn(me, id, today, null), () -> userBookStatusService.reread(me, id)));
			int firstRows = count("SELECT COUNT(*) FROM reading_log WHERE cycle_id = ?", first);
			int secondRows = count(
					"SELECT COUNT(*) FROM reading_log l JOIN reading_cycle c ON c.id = l.cycle_id WHERE c.user_book_id = ? AND c.cycle_no = 2",
					id);
			report("log+reread", round, results, "cycle1Rows=" + firstRows + " cycle2Rows=" + secondRows,
					ErrorCode.INVALID_LOG_STATUS);

			assertThat(unexpected(results, ErrorCode.INVALID_LOG_STATUS)).as("round %d", round).isEmpty();
			assertThat(isFailure(results.get(1))).as("round %d: 재독은 성공", round).isFalse();
			assertThat(firstRows).as("round %d: 끝난 회독 1에는 기록이 붙지 않는다", round).isZero();
			if (isFailure(results.get(0))) {
				assertThat(secondRows).as("round %d", round).isZero();
			}
			else {
				assertThat(((ReadingLogService.Saved) results.get(0)).cycleNo()).as("round %d", round).isEqualTo(2);
				assertThat(secondRows).as("round %d", round).isEqualTo(1);
			}
		}
	}

	@Test
	void READING_책에_기록과_DONE_전환이_동시에_오면_기록은_회독_1에_붙거나_409다() throws Exception {
		for (int round = 0; round < ROUNDS; round++) {
			Long me = member("log-finish-" + round);
			long id = userBook(me, 925300000L + round, "READING");
			long first = cycle(id, me, 1, null);

			List<Object> results = runConcurrently(List.of(logOn(me, id, DAY, null),
					() -> userBookStatusService.changeStatus(me, id, UserBookStatus.DONE)));
			int rows = count("SELECT COUNT(*) FROM reading_log WHERE cycle_id = ?", first);
			report("log+finish", round, results, "rows=" + rows, ErrorCode.INVALID_LOG_STATUS);

			assertThat(unexpected(results, ErrorCode.INVALID_LOG_STATUS)).as("round %d", round).isEmpty();
			assertThat(isFailure(results.get(1))).as("round %d: 완독 전환은 성공", round).isFalse();
			assertThat(rows).as("round %d", round).isEqualTo(isFailure(results.get(0)) ? 0 : 1);
		}
	}

	@Test
	void 같은_회독에_기록과_다른_기록_수정이_동시에_와도_current_page는_큰_값이다() throws Exception {
		for (int round = 0; round < ROUNDS; round++) {
			Long me = member("log-page-" + round);
			long id = userBook(me, 925400000L + round, "READING");
			long cycleId = cycle(id, me, 1, null);
			long existing = insert("reading_log",
					Map.of("cycle_id", cycleId, "user_id", me, "read_date", DAY.minusDays(1), "end_page", 10));
			// 라운드마다 어느 쪽이 큰 값인지 바꾼다
			int postPage = (round % 2 == 0) ? 100 : 200;
			int patchPage = (round % 2 == 0) ? 200 : 100;

			List<Object> results = runConcurrently(List.of(logOn(me, id, DAY, postPage),
					() -> readingLogService.update(me, existing, new ReadingLogService.Content(1, patchPage, null))));
			Integer currentPage = jdbcTemplate.queryForObject("SELECT current_page FROM reading_cycle WHERE id = ?",
					Integer.class, cycleId);
			report("log+patch", round, results, "currentPage=" + currentPage);

			assertThat(unexpected(results)).as("round %d: 데드락 등 예외가 없어야 한다", round).isEmpty();
			assertThat(currentPage).as("round %d", round).isEqualTo(200);
		}
	}

	@Test
	void 기록_수정으로_쪽수가_오르는_중에_완독해도_current_page가_유지된다() throws Exception {
		for (int round = 0; round < ROUNDS; round++) {
			Long me = member("log-patch-finish-" + round);
			long id = userBook(me, 925500000L + round, "READING");
			long cycleId = cycle(id, me, 1, null);
			jdbcTemplate.update("UPDATE reading_cycle SET current_page = 10 WHERE id = ?", cycleId);
			long existing = insert("reading_log",
					Map.of("cycle_id", cycleId, "user_id", me, "read_date", DAY, "end_page", 10));

			List<Object> results = runConcurrently(List.of(
					() -> readingLogService.update(me, existing, new ReadingLogService.Content(1, 200, null)),
					() -> userBookStatusService.changeStatus(me, id, UserBookStatus.DONE)));
			Map<String, Object> row = jdbcTemplate.queryForMap("SELECT * FROM reading_cycle WHERE id = ?", cycleId);
			report("patch+finish", round, results,
					"currentPage=" + row.get("current_page") + " finishedAt=" + row.get("finished_at"));

			assertThat(unexpected(results)).as("round %d: 예외가 없어야 한다", round).isEmpty();
			assertThat(((Number) row.get("current_page")).intValue()).as("round %d: 완독이 옛 쪽수로 덮어쓰지 않는다", round)
				.isEqualTo(200);
			assertThat(row.get("finished_at")).as("round %d", round).isNotNull();
		}
	}


	// --- 기록하면서 완독 (#94) ---

	private Callable<Object> finishOn(Long memberId, long userBookId, LocalDate readDate) {
		return () -> readingLogService.create(memberId, userBookId, readDate,
				new ReadingLogService.Content(null, null, null), true);
	}

	@Test
	void 같은_책에_완독_기록_2건이_동시에_오면_1건만_성공하고_완독일은_그_기록_날짜다() throws Exception {
		for (int round = 0; round < ROUNDS; round++) {
			Long me = member("finish-twice-" + round);
			long id = userBook(me, 925900000L + round, "READING");
			long cycleId = cycle(id, me, 1, null);
			LocalDate other = DAY.plusDays(1);

			List<Object> results = runConcurrently(List.of(finishOn(me, id, DAY), finishOn(me, id, other)));
			int rows = count("SELECT COUNT(*) FROM reading_log WHERE cycle_id = ?", cycleId);
			report("finish-twice", round, results, "rows=" + rows, ErrorCode.INVALID_LOG_STATUS,
					ErrorCode.FINISH_BEFORE_LAST_LOG);

			// 먼저 커밋한 쪽이 DONE으로 만들면 다른 쪽은 INVALID_LOG_STATUS.
			// [추측] 락 순서상 FINISH_BEFORE_LAST_LOG는 나오지 않지만, 나와도 데이터는 맞으므로 허용 목록에 둔다
			assertThat(unexpected(results, ErrorCode.INVALID_LOG_STATUS, ErrorCode.FINISH_BEFORE_LAST_LOG))
				.as("round %d: 데드락 등 예외가 없어야 한다", round)
				.isEmpty();
			assertThat(results.stream().filter(r -> !isFailure(r)).count()).as("round %d", round).isEqualTo(1);
			assertThat(rows).as("round %d", round).isEqualTo(1);
			assertThat(jdbcTemplate.queryForObject("SELECT status FROM user_book WHERE id = ?", String.class, id))
				.as("round %d", round)
				.isEqualTo("DONE");
			LocalDate logDate = jdbcTemplate.queryForObject("SELECT read_date FROM reading_log WHERE cycle_id = ?",
					LocalDate.class, cycleId);
			LocalDate finishedAt = jdbcTemplate.queryForObject("SELECT finished_at FROM reading_cycle WHERE id = ?",
					LocalDate.class, cycleId);
			assertThat(finishedAt).as("round %d: 완독일 = 남은 기록 날짜", round).isEqualTo(logDate);
		}
	}

	@Test
	void 완독_기록과_잠시_멈춤_전환이_동시에_와도_데드락_없이_마지막은_DONE이다() throws Exception {
		for (int round = 0; round < ROUNDS; round++) {
			Long me = member("finish-pause-" + round);
			long id = userBook(me, 925910000L + round, "READING");
			long cycleId = cycle(id, me, 1, null);

			List<Object> results = runConcurrently(List.of(finishOn(me, id, DAY),
					() -> userBookStatusService.changeStatus(me, id, UserBookStatus.PAUSED)));
			int rows = count("SELECT COUNT(*) FROM reading_log WHERE cycle_id = ?", cycleId);
			report("finish+pause", round, results, "rows=" + rows, ErrorCode.INVALID_STATUS_TRANSITION);

			// 완독이 먼저면 DONE → PAUSED는 409. 멈춤이 먼저면 PAUSED 책도 기록과 함께 완독된다. 어느 쪽이든 끝은 DONE
			assertThat(unexpected(results, ErrorCode.INVALID_STATUS_TRANSITION))
				.as("round %d: 데드락 등 예외가 없어야 한다", round)
				.isEmpty();
			assertThat(isFailure(results.get(0))).as("round %d: 완독 기록은 항상 성공", round).isFalse();
			assertThat(rows).as("round %d", round).isEqualTo(1);
			assertThat(jdbcTemplate.queryForObject("SELECT status FROM user_book WHERE id = ?", String.class, id))
				.as("round %d", round)
				.isEqualTo("DONE");
		}
	}

}
