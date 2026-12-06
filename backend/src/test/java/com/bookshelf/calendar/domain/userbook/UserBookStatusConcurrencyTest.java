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
 * 같은 userBook에 상태 변경이 동시에 2개 올 때 (실제 MySQL 8.4, Testcontainers).
 * 두 스레드를 CountDownLatch로 같은 순간에 출발시킨다. 경쟁은 매번 일어나지 않으므로 ROUNDS번 반복해
 * 한 번이라도 어긋나면 실패하게 한다 (락이 없으면 거의 확실히 한 번은 어긋난다).
 * 테스트 구성(@MockitoBean BookSearchClient 하나)은 UserBookServiceConcurrencyTest와 같게 두어 컨텍스트를 공유한다.
 */
@SpringBootTest
@Import(TestcontainersConfiguration.class)
class UserBookStatusConcurrencyTest {

	private static final int ROUNDS = 20;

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
		jdbcTemplate.update("DELETE FROM reading_cycle");
		jdbcTemplate.update("DELETE FROM user_book");
		jdbcTemplate.update("DELETE FROM book");
		memberRepository.deleteAllInBatch();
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

	private void cycle(long userBookId, Long memberId) {
		Map<String, Object> values = new HashMap<>();
		values.put("user_book_id", userBookId);
		values.put("user_id", memberId);
		values.put("cycle_no", 1);
		values.put("started_at", LocalDate.of(2026, 11, 3));
		insert("reading_cycle", values);
	}

	/** 결과: 성공이면 Changed, 실패면 그 예외 */
	private List<Object> runConcurrently(Long memberId, long userBookId, List<UserBookStatus> targets)
			throws Exception {
		int threads = targets.size();
		ExecutorService executor = Executors.newFixedThreadPool(threads);
		CountDownLatch ready = new CountDownLatch(threads);
		CountDownLatch start = new CountDownLatch(1);
		List<Future<UserBookStatusService.Changed>> futures = new ArrayList<>();
		try {
			for (UserBookStatus target : targets) {
				futures.add(executor.submit(() -> {
					ready.countDown();
					start.await();
					return userBookStatusService.changeStatus(memberId, userBookId, target);
				}));
			}
			assertThat(ready.await(10, TimeUnit.SECONDS)).isTrue();
			start.countDown();

			List<Object> results = new ArrayList<>();
			for (Future<UserBookStatusService.Changed> future : futures) {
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

	private static boolean isInvalidTransition(Object result) {
		return result instanceof BusinessException be && be.getErrorCode() == ErrorCode.INVALID_STATUS_TRANSITION;
	}

	private static long successes(List<Object> results) {
		return results.stream().filter(UserBookStatusService.Changed.class::isInstance).count();
	}

	private int count(String sql, Object... args) {
		return jdbcTemplate.queryForObject(sql, Integer.class, args);
	}

	@Test
	void WISH에서_READING으로_동시에_2번_바꾸면_하나만_성공하고_회독은_1개다() throws Exception {
		for (int round = 0; round < ROUNDS; round++) {
			// 라운드마다 새 사용자: 한 사용자로 돌리면 앞 라운드의 READING이 쌓여 11번째 라운드부터 10권 제한(#18)에 걸린다
			Long memberId = memberRepository.save(Member.create("독자", "KAKAO", "conc-wish-" + round)).getId();
			long id = userBook(memberId, 918000000L + round, "WISH");

			List<Object> results = runConcurrently(memberId, id, List.of(UserBookStatus.READING, UserBookStatus.READING));

			assertThat(results).as("round %d: 예상하지 못한 예외(500으로 이어짐)가 없어야 한다", round)
				.allMatch(r -> r instanceof UserBookStatusService.Changed || isInvalidTransition(r));
			assertThat(successes(results)).as("round %d", round).isEqualTo(1);
			assertThat(count("SELECT COUNT(*) FROM reading_cycle WHERE user_book_id = ?", id)).as("round %d", round)
				.isEqualTo(1);
		}
	}

	@Test
	void READING에서_DONE과_PAUSED가_동시에_오면_하나만_성공하고_상태와_회독이_일관된다() throws Exception {
		Long memberId = memberRepository.save(Member.create("독자", "KAKAO", "conc-done-paused")).getId();
		for (int round = 0; round < ROUNDS; round++) {
			long id = userBook(memberId, 918100000L + round, "READING");
			cycle(id, memberId);

			List<Object> results = runConcurrently(memberId, id, List.of(UserBookStatus.DONE, UserBookStatus.PAUSED));

			assertThat(results).as("round %d: 예상하지 못한 예외가 없어야 한다", round)
				.allMatch(r -> r instanceof UserBookStatusService.Changed || isInvalidTransition(r));
			assertThat(successes(results)).as("round %d: 둘 다 성공하면 나중 쓰기가 앞 결과를 덮는다", round).isEqualTo(1);

			String status = jdbcTemplate.queryForObject("SELECT status FROM user_book WHERE id = ?", String.class, id);
			int finished = count("SELECT COUNT(*) FROM reading_cycle WHERE user_book_id = ? AND finished_at IS NOT NULL",
					id);
			if (status.equals("DONE")) {
				assertThat(finished).as("round %d: DONE이면 완독일이 있다", round).isEqualTo(1);
			}
			else {
				assertThat(status).as("round %d", round).isEqualTo("PAUSED");
				assertThat(finished).as("round %d: PAUSED면 완독일이 없다", round).isZero();
			}
		}
	}

	/**
	 * 회귀 (#27에서 발견): 완독(DONE)이 회독의 finished_at을 쓰면, 그 컬럼이 FK(user_id)로 시작하는 인덱스
	 * idx_reading_cycle_user_id_finished_at에 들어 있어 InnoDB가 users 행에 공유락을 건다. DONE이 users를 잠그지 않고
	 * user_book만 잠그면, users를 먼저 잠근 READING 요청과 서로를 기다려 데드락(500)이 났다 (수정 전 측정: 100라운드 중 100번).
	 */
	@Test
	void READING에서_DONE과_READING이_동시에_오면_데드락_없이_하나만_성공한다() throws Exception {
		for (int round = 0; round < ROUNDS; round++) {
			Long memberId = memberRepository.save(Member.create("독자", "KAKAO", "conc-done-reading-" + round)).getId();
			long id = userBook(memberId, 918200000L + round, "READING");
			cycle(id, memberId);

			List<Object> results = runConcurrently(memberId, id, List.of(UserBookStatus.DONE, UserBookStatus.READING));
			System.out.printf("[status] scenario=done+reading round=%d results=%s%n", round, results.stream()
				.map(r -> (r instanceof UserBookStatusService.Changed) ? "OK"
						: (r instanceof BusinessException be) ? be.getErrorCode().getCode() : r.getClass().getSimpleName())
				.toList());

			assertThat(results).as("round %d: 데드락 등 예상하지 못한 예외(500)가 없어야 한다", round)
				.allMatch(r -> r instanceof UserBookStatusService.Changed || isInvalidTransition(r));
			// READING → READING은 허용 전이가 아니고, DONE → READING은 재독으로만 가능하므로 READING 요청은 항상 409
			assertThat(results.get(0)).as("round %d: DONE 성공", round).isInstanceOf(UserBookStatusService.Changed.class);
			assertThat(isInvalidTransition(results.get(1))).as("round %d: READING은 409", round).isTrue();
			assertThat(jdbcTemplate.queryForObject("SELECT status FROM user_book WHERE id = ?", String.class, id))
				.as("round %d", round)
				.isEqualTo("DONE");
			assertThat(count("SELECT COUNT(*) FROM reading_cycle WHERE user_book_id = ? AND finished_at IS NOT NULL", id))
				.as("round %d", round)
				.isEqualTo(1);
		}
	}

}
