package com.bookshelf.calendar.domain.userbook;

import static org.assertj.core.api.Assertions.assertThat;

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
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.simple.SimpleJdbcInsert;
import org.springframework.test.context.bean.override.mockito.MockitoBean;

/**
 * 재독(#20)의 동시 요청 (실제 MySQL 8.4, Testcontainers). 스레드를 CountDownLatch로 같은 순간에 출발시킨다.
 * 경쟁은 매번 일어나지 않으므로 ROUNDS번 반복해 한 번이라도 어긋나면 실패하게 한다.
 * <ul>
 * <li>같은 책 재독 2번: uk(user_book_id, cycle_no)가 있어 회독 수는 락 없이도 맞을 수 있다. 락이 없을 때의 실패는
 * 중복 키 예외(500)로 드러나므로 "성공 또는 409 외의 결과가 없다"를 반드시 단언한다</li>
 * <li>READING 9권 + 서로 다른 DONE 책 20권 재독: 기대 성공이 1이라 커넥션 풀(10)과 제한(10)이 같아 생기는 착시가 없다</li>
 * </ul>
 * 테스트 구성(@MockitoBean BookSearchClient 하나)은 다른 동시성 테스트와 같게 두어 컨텍스트를 공유한다.
 */
@SpringBootTest
@Import(TestcontainersConfiguration.class)
class RereadConcurrencyTest {

	private static final int ROUNDS = 20;

	private static final int DONE_BOOKS = 20;

	@Autowired
	UserBookStatusService userBookStatusService;

	@Autowired
	MemberRepository memberRepository;

	@Autowired
	JdbcTemplate jdbcTemplate;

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

	// --- 도우미 ---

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

	private void cycle(long userBookId, Long memberId, LocalDate finishedAt) {
		Map<String, Object> values = new HashMap<>();
		values.put("user_book_id", userBookId);
		values.put("user_id", memberId);
		values.put("cycle_no", 1);
		values.put("started_at", LocalDate.of(2026, 11, 3));
		values.put("finished_at", finishedAt);
		values.put("finished_precision", (finishedAt == null) ? null : "DAY");
		insert("reading_cycle", values);
	}

	private long doneBook(Long memberId, long itemId) {
		long id = userBook(memberId, itemId, "DONE");
		cycle(id, memberId, LocalDate.of(2026, 11, 20));
		return id;
	}

	/** 결과: 성공이면 Changed, 실패면 그 예외 */
	private List<Object> runConcurrently(List<Callable<UserBookStatusService.Changed>> tasks) throws Exception {
		int threads = tasks.size();
		ExecutorService executor = Executors.newFixedThreadPool(threads);
		CountDownLatch ready = new CountDownLatch(threads);
		CountDownLatch start = new CountDownLatch(1);
		List<Future<UserBookStatusService.Changed>> futures = new ArrayList<>();
		try {
			for (Callable<UserBookStatusService.Changed> task : tasks) {
				futures.add(executor.submit(() -> {
					ready.countDown();
					start.await();
					return task.call();
				}));
			}
			assertThat(ready.await(10, TimeUnit.SECONDS)).isTrue();
			start.countDown();

			List<Object> results = new ArrayList<>();
			for (Future<UserBookStatusService.Changed> future : futures) {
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

	private Callable<UserBookStatusService.Changed> reread(Long memberId, long userBookId) {
		return () -> userBookStatusService.reread(memberId, userBookId);
	}

	private static boolean hasCode(Object result, ErrorCode code) {
		return result instanceof BusinessException be && be.getErrorCode() == code;
	}

	private static long successes(List<Object> results) {
		return results.stream().filter(UserBookStatusService.Changed.class::isInstance).count();
	}

	private static List<Object> others(List<Object> results, ErrorCode expected) {
		return results.stream()
			.filter(r -> !(r instanceof UserBookStatusService.Changed) && !hasCode(r, expected))
			.toList();
	}

	private int count(String sql, Object... args) {
		return jdbcTemplate.queryForObject(sql, Integer.class, args);
	}

	private int readingCount(Long memberId) {
		return count("SELECT COUNT(*) FROM user_book WHERE user_id = ? AND status = 'READING'", memberId);
	}

	/** 결과 요약 한 줄 (락 없음/있음 비교용. build/test-results의 system-out에 남는다) */
	private static void report(String scenario, int round, List<Object> results, ErrorCode expected, int cycles,
			int reading) {
		System.out.printf("[reread] scenario=%s round=%d success=%d expected409=%d other=%d cycles=%d reading=%d%s%n",
				scenario, round, successes(results), results.stream().filter(r -> hasCode(r, expected)).count(),
				others(results, expected).size(), cycles, reading,
				others(results, expected).isEmpty() ? ""
						: " otherTypes=" + others(results, expected).stream()
							.map(r -> r.getClass().getSimpleName())
							.distinct()
							.toList());
	}

	// --- 시나리오 ---

	@Test
	void 같은_책을_동시에_2번_재독하면_하나만_성공하고_회독은_하나만_늘어난다() throws Exception {
		for (int round = 0; round < ROUNDS; round++) {
			// 라운드마다 새 사용자: 앞 라운드의 READING이 쌓여 10권 제한에 걸리지 않게
			Long memberId = memberRepository.save(Member.create("독자", "KAKAO", "reread-same-" + round)).getId();
			long id = doneBook(memberId, 922000000L + round);

			List<Object> results = runConcurrently(List.of(reread(memberId, id), reread(memberId, id)));
			int cycles = count("SELECT COUNT(*) FROM reading_cycle WHERE user_book_id = ?", id);
			report("same-book", round, results, ErrorCode.INVALID_STATUS_TRANSITION, cycles, readingCount(memberId));

			assertThat(others(results, ErrorCode.INVALID_STATUS_TRANSITION))
				.as("round %d: 예상하지 못한 예외(500으로 이어짐)가 없어야 한다", round)
				.isEmpty();
			assertThat(successes(results)).as("round %d", round).isEqualTo(1);
			assertThat(cycles).as("round %d: 회독 1 + 새 회독 1", round).isEqualTo(2);
			assertThat(count("SELECT MAX(cycle_no) FROM reading_cycle WHERE user_book_id = ?", id)).as("round %d", round)
				.isEqualTo(2);
			assertThat(jdbcTemplate.queryForObject("SELECT status FROM user_book WHERE id = ?", String.class, id))
				.as("round %d", round)
				.isEqualTo("READING");
		}
	}

	@Test
	void READING_9권에서_서로_다른_DONE_책_20권을_동시에_재독하면_1권만_성공한다() throws Exception {
		Long memberId = memberRepository.save(Member.create("독자", "KAKAO", "reread-limit")).getId();
		for (int i = 0; i < 9; i++) {
			long id = userBook(memberId, 922100000L + i, "READING");
			cycle(id, memberId, null);
		}
		List<Long> doneIds = new ArrayList<>();
		for (int i = 0; i < DONE_BOOKS; i++) {
			doneIds.add(doneBook(memberId, 922200000L + i));
		}

		List<Object> results = runConcurrently(doneIds.stream().map(id -> reread(memberId, id)).toList());
		int newCycles = count("SELECT COUNT(*) FROM reading_cycle WHERE user_id = ? AND cycle_no = 2", memberId);
		report("limit", 0, results, ErrorCode.READING_LIMIT_EXCEEDED, newCycles, readingCount(memberId));

		assertThat(others(results, ErrorCode.READING_LIMIT_EXCEEDED))
			.as("예상하지 못한 예외(500·락 타임아웃·커넥션 고갈)가 없어야 한다")
			.isEmpty();
		assertThat(successes(results)).isEqualTo(1);
		assertThat(readingCount(memberId)).as("READING은 10권을 넘지 않는다").isEqualTo(10);
		assertThat(newCycles).as("새 회독은 성공한 1권에만").isEqualTo(1);
	}

}
