package com.bookshelf.calendar.domain.userbook;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.BDDMockito.given;

import com.bookshelf.calendar.TestcontainersConfiguration;
import com.bookshelf.calendar.common.error.BusinessException;
import com.bookshelf.calendar.common.error.ErrorCode;
import com.bookshelf.calendar.domain.member.Member;
import com.bookshelf.calendar.domain.member.MemberRepository;
import com.bookshelf.calendar.domain.reading.FinishedOn;
import com.bookshelf.calendar.external.booksearch.BookSearchClient;
import com.bookshelf.calendar.external.booksearch.BookSummary;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.YearMonth;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Optional;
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
 * 빠른 등록 동시 요청 (#37, 실제 MySQL 8.4, Testcontainers). 두 스레드를 CountDownLatch로 같은 순간에 출발시킨다.
 * <ul>
 * <li>① 같은 새 책 빠른 등록 2번 (YES24 응답을 늦춰 둘 다 book 단계를 지난 뒤 경쟁): 성공 1 + ALREADY_IN_SHELF 1</li>
 * <li>② 같은 WISH 책 빠른 등록 2번: 성공 1 + ALREADY_IN_SHELF 1, 회독 1</li>
 * <li>③ WISH 책 빠른 등록 + 상태 변경(WISH → READING): 하나만 성공, 상태와 회독이 일관된다</li>
 * <li>④ WISH 책 빠른 등록 + 삭제: 둘 다 성공(삭제가 먼저면 빠른 등록이 새로 만든다), 고아 회독 없음</li>
 * <li>⑤ 새 책 빠른 등록 + 담기(WISH): 빠른 등록은 항상 성공(담기가 먼저면 WISH를 전환), user_book 1, 최종 DONE + 회독 1</li>
 * </ul>
 * 모든 시나리오에서 예상하지 못한 예외(데드락·FK 위반 → 500)는 0이어야 한다. 시나리오마다 라운드별 결과를 [quick] 줄로 출력한다.
 * 테스트 구성(@MockitoBean BookSearchClient 하나)은 다른 동시성 테스트와 같게 두어 컨텍스트를 공유한다. itemId는 938xxxxxx를 쓴다.
 */
@SpringBootTest
@Import(TestcontainersConfiguration.class)
class QuickDoneConcurrencyTest {

	private static final int ROUNDS = 20;
	private static final long YES24_DELAY_MILLIS = 300;
	private static final FinishedOn MARCH = FinishedOn.ofMonth(YearMonth.of(2026, 3));

	@Autowired
	UserBookService userBookService;

	@Autowired
	UserBookStatusService userBookStatusService;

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

	private static BookSummary book(long itemId) {
		return new BookSummary(itemId, "978" + String.format("%010d", itemId), "샘플 도서", null, null, null,
				LocalDate.of(2026, 1, 1), null, null, null, null, null, null, null,
				"https://www.yes24.com/product/goods/" + itemId);
	}

	private void slowYes24(long itemId) {
		given(bookSearchClient.findByItemId(itemId)).willAnswer(invocation -> {
			Thread.sleep(YES24_DELAY_MILLIS);
			return Optional.of(book(itemId));
		});
	}

	private long insert(String table, Map<String, Object> values) {
		return new SimpleJdbcInsert(jdbcTemplate).withTableName(table)
			.usingGeneratedKeyColumns("id")
			.executeAndReturnKey(values)
			.longValue();
	}

	private long wishBook(Long memberId, long itemId) {
		long bookId = insert("book", Map.of("source", "YES24", "isbn13", "978" + String.format("%010d", itemId),
				"yes24_item_id", itemId, "created_at", LocalDateTime.of(2026, 1, 1, 0, 0)));
		return insert("user_book", Map.of("user_id", memberId, "book_id", bookId, "status", "WISH", "created_at",
				LocalDateTime.of(2026, 11, 1, 0, 0)));
	}

	/** 결과: 성공이면 반환값(없으면 "OK"), 실패면 그 예외 */
	private List<Object> runConcurrently(List<Callable<Object>> tasks) throws Exception {
		ExecutorService executor = Executors.newFixedThreadPool(tasks.size());
		CountDownLatch ready = new CountDownLatch(tasks.size());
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
					results.add(future.get(30, TimeUnit.SECONDS));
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

	private Callable<Object> quickDone(Long memberId, long itemId) {
		return () -> userBookService.quickDone(memberId, itemId, MARCH);
	}

	private static boolean is(Object result, ErrorCode code) {
		return result instanceof BusinessException be && be.getErrorCode() == code;
	}

	private static boolean isSuccess(Object result) {
		return !(result instanceof Throwable);
	}

	private static String describe(Object result) {
		if (result instanceof BusinessException be) {
			return be.getErrorCode().getCode();
		}
		if (result instanceof Throwable t) {
			return t.getClass().getSimpleName();
		}
		return "OK";
	}

	private static void print(String scenario, int round, List<Object> results) {
		System.out.printf("[quick] scenario=%s round=%d results=%s%n", scenario, round,
				results.stream().map(QuickDoneConcurrencyTest::describe).toList());
	}

	private int count(String sql, Object... args) {
		return jdbcTemplate.queryForObject(sql, Integer.class, args);
	}

	/** 사용자의 서재 항목이 있으면 DONE + 끝난 회독 1개, 서재 항목 없이 남은 회독은 없다 */
	private void assertConsistentDone(Long memberId, int round) {
		assertThat(count("SELECT COUNT(*) FROM reading_cycle rc LEFT JOIN user_book ub ON ub.id = rc.user_book_id "
				+ "WHERE rc.user_id = ? AND ub.id IS NULL", memberId))
			.as("round %d: 고아 회독 없음", round)
			.isZero();
		for (Map<String, Object> row : jdbcTemplate.queryForList("SELECT id, status FROM user_book WHERE user_id = ?",
				memberId)) {
			assertThat(row.get("status")).as("round %d", round).isEqualTo("DONE");
			assertThat(count("SELECT COUNT(*) FROM reading_cycle WHERE user_book_id = ? AND cycle_no = 1 "
					+ "AND started_at IS NULL AND finished_at = '2026-03-01' AND finished_precision = 'MONTH'",
					row.get("id")))
				.as("round %d: DONE이면 빠른 등록 회독 1개", round)
				.isEqualTo(1);
			assertThat(count("SELECT COUNT(*) FROM reading_cycle WHERE user_book_id = ?", row.get("id")))
				.as("round %d", round)
				.isEqualTo(1);
		}
	}

	// --- 시나리오 ---

	@Test
	void 같은_새_책을_동시에_2번_빠른_등록하면_성공1_ALREADY_IN_SHELF1이고_서재와_회독은_1개다() throws Exception {
		for (int round = 0; round < ROUNDS; round++) {
			Long memberId = member("qd-conc-new-" + round);
			long itemId = 938000000L + round;
			slowYes24(itemId);

			List<Object> results = runConcurrently(List.of(quickDone(memberId, itemId), quickDone(memberId, itemId)));
			print("new+new", round, results);

			assertThat(results).as("round %d: 예상하지 못한 예외(500)가 없어야 한다", round)
				.allMatch(r -> isSuccess(r) || is(r, ErrorCode.ALREADY_IN_SHELF));
			assertThat(results.stream().filter(QuickDoneConcurrencyTest::isSuccess).count()).as("round %d", round)
				.isEqualTo(1);
			assertThat(count("SELECT COUNT(*) FROM user_book WHERE user_id = ?", memberId)).as("round %d", round)
				.isEqualTo(1);
			assertConsistentDone(memberId, round);
		}
	}

	@Test
	void 같은_WISH_책을_동시에_2번_빠른_등록하면_성공1_ALREADY_IN_SHELF1이고_회독은_1개다() throws Exception {
		for (int round = 0; round < ROUNDS; round++) {
			Long memberId = member("qd-conc-wish-" + round);
			long itemId = 938100000L + round;
			wishBook(memberId, itemId);

			List<Object> results = runConcurrently(List.of(quickDone(memberId, itemId), quickDone(memberId, itemId)));
			print("wish+wish", round, results);

			assertThat(results).as("round %d: 예상하지 못한 예외(500)가 없어야 한다", round)
				.allMatch(r -> isSuccess(r) || is(r, ErrorCode.ALREADY_IN_SHELF));
			assertThat(results.stream().filter(QuickDoneConcurrencyTest::isSuccess).count()).as("round %d", round)
				.isEqualTo(1);
			assertConsistentDone(memberId, round);
		}
	}

	@Test
	void WISH_책_빠른_등록과_READING_전환이_동시에_오면_데드락_없이_하나만_성공한다() throws Exception {
		for (int round = 0; round < ROUNDS; round++) {
			Long memberId = member("qd-conc-status-" + round);
			long itemId = 938200000L + round;
			long id = wishBook(memberId, itemId);

			List<Object> results = runConcurrently(List.of(quickDone(memberId, itemId),
					() -> userBookStatusService.changeStatus(memberId, id, UserBookStatus.READING)));
			print("quick+status", round, results);

			Object quick = results.get(0);
			Object change = results.get(1);
			assertThat(isSuccess(quick) || is(quick, ErrorCode.ALREADY_IN_SHELF))
				.as("round %d: 빠른 등록 결과 %s", round, describe(quick))
				.isTrue();
			assertThat(isSuccess(change) || is(change, ErrorCode.INVALID_STATUS_TRANSITION))
				.as("round %d: 상태 변경 결과 %s", round, describe(change))
				.isTrue();
			assertThat(isSuccess(quick) ^ isSuccess(change)).as("round %d: 정확히 하나만 성공", round).isTrue();

			String status = jdbcTemplate.queryForObject("SELECT status FROM user_book WHERE id = ?", String.class, id);
			if (isSuccess(quick)) {
				assertThat(status).as("round %d", round).isEqualTo("DONE");
				assertConsistentDone(memberId, round);
			}
			else {
				assertThat(status).as("round %d", round).isEqualTo("READING");
				assertThat(count("SELECT COUNT(*) FROM reading_cycle WHERE user_book_id = ? AND started_at IS NOT NULL "
						+ "AND finished_at IS NULL", id))
					.as("round %d: READING이면 시작한 회독 1개", round)
					.isEqualTo(1);
				assertThat(count("SELECT COUNT(*) FROM reading_cycle WHERE user_book_id = ?", id)).as("round %d", round)
					.isEqualTo(1);
			}
		}
	}

	@Test
	void WISH_책_빠른_등록과_삭제가_동시에_오면_500_없이_둘_다_성공하고_고아_회독이_없다() throws Exception {
		for (int round = 0; round < ROUNDS; round++) {
			Long memberId = member("qd-conc-delete-" + round);
			long itemId = 938300000L + round;
			long id = wishBook(memberId, itemId);

			List<Object> results = runConcurrently(List.of(quickDone(memberId, itemId), () -> {
				userBookDeleteService.delete(memberId, id);
				return "OK";
			}));
			print("quick+delete", round, results);

			// 삭제가 먼저면 빠른 등록은 서재에 없는 책으로 보고 새로 만든다. 빠른 등록이 먼저면 삭제가 회독까지 지운다
			assertThat(results).as("round %d: 예상하지 못한 예외(500)가 없어야 한다", round)
				.allMatch(QuickDoneConcurrencyTest::isSuccess);
			assertThat(count("SELECT COUNT(*) FROM user_book WHERE user_id = ?", memberId)).as("round %d", round)
				.isLessThanOrEqualTo(1);
			assertConsistentDone(memberId, round);
		}
	}

	@Test
	void 새_책_빠른_등록과_WISH_담기가_동시에_오면_빠른_등록은_항상_성공하고_최종_DONE이다() throws Exception {
		for (int round = 0; round < ROUNDS; round++) {
			Long memberId = member("qd-conc-add-" + round);
			long itemId = 938400000L + round;
			slowYes24(itemId);

			List<Object> results = runConcurrently(List.of(quickDone(memberId, itemId),
					() -> userBookService.addYes24Book(memberId, itemId, UserBookStatus.WISH)));
			print("quick+add", round, results);

			Object quick = results.get(0);
			Object add = results.get(1);
			assertThat(isSuccess(add) || is(add, ErrorCode.ALREADY_IN_SHELF))
				.as("round %d: 담기 결과 %s", round, describe(add))
				.isTrue();
			// 담기가 먼저 커밋되면 빠른 등록은 WISH를 보고 전환한다. 먼저 담긴 WISH 때문에 빠른 등록이 409가 되면 안 된다
			assertThat(isSuccess(quick)).as("round %d: 빠른 등록 결과 %s", round, describe(quick)).isTrue();
			if (isSuccess(add)) {
				assertThat(((UserBookService.QuickDone) quick).fromWish()).as("round %d: 담기 성공이면 WISH 전환", round)
					.isTrue();
			}
			assertThat(count("SELECT COUNT(*) FROM user_book WHERE user_id = ?", memberId)).as("round %d", round)
				.isEqualTo(1);
			assertConsistentDone(memberId, round);
		}
	}

}
