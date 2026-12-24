package com.bookshelf.calendar.domain.member;

import static org.assertj.core.api.Assertions.assertThat;

import com.bookshelf.calendar.TestcontainersConfiguration;
import com.bookshelf.calendar.common.error.BusinessException;
import com.bookshelf.calendar.common.error.ErrorCode;
import com.bookshelf.calendar.domain.reading.FinishedOn;
import com.bookshelf.calendar.domain.reading.FinishedPrecision;
import com.bookshelf.calendar.domain.reading.ReadingLogService;
import com.bookshelf.calendar.domain.userbook.UserBookService;
import com.bookshelf.calendar.domain.userbook.UserBookStatus;
import com.bookshelf.calendar.external.kakao.KakaoUnlinkClient;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.ArrayList;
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
 * 회원 탈퇴(#124)와 다른 요청의 동시 실행 (실제 MySQL, Testcontainers). 라운드마다 새 회원으로, 출발 시차를 바꿔 가며 반복한다.
 * 탈퇴는 항상 성공하고, 같은 회원의 상대 요청은 성공(그 데이터까지 지워짐) 또는 401·404여야 한다.
 * 데드락·FK 위반처럼 500으로 이어지는 예외와 남은 행이 없어야 한다.
 */
@SpringBootTest
@Import(TestcontainersConfiguration.class)
class MemberWithdrawConcurrencyTest {

	private static final int ROUNDS = 20;

	@Autowired
	MemberWithdrawService memberWithdrawService;

	@Autowired
	ReadingLogService readingLogService;

	@Autowired
	UserBookService userBookService;

	@Autowired
	MemberRepository memberRepository;

	@Autowired
	JdbcTemplate jdbcTemplate;

	@MockitoBean
	KakaoUnlinkClient kakaoUnlinkClient;

	@AfterEach
	void cleanUp() {
		jdbcTemplate.update("DELETE FROM reading_log");
		jdbcTemplate.update("DELETE FROM reading_cycle");
		jdbcTemplate.update("DELETE FROM user_book");
		jdbcTemplate.update("DELETE FROM book");
		memberRepository.deleteAllInBatch();
	}

	@Test
	void a_탈퇴와_기록하기() throws Exception {
		runRounds("log", 0, (me, userBookId, newItemId) -> readingLogService.create(me, userBookId,
				LocalDate.of(2026, 11, 20), new ReadingLogService.Content(null, 50, null)));
	}

	@Test
	void b_탈퇴와_읽는_중으로_담기() throws Exception {
		runRounds("reading", 1000, (me, userBookId, newItemId) -> userBookService.addYes24Book(me, newItemId,
				UserBookStatus.READING));
	}

	@Test
	void c_탈퇴와_위시로_담기() throws Exception {
		runRounds("wish", 2000,
				(me, userBookId, newItemId) -> userBookService.addYes24Book(me, newItemId, UserBookStatus.WISH));
	}

	@Test
	void d_탈퇴와_빠른_등록() throws Exception {
		runRounds("quick", 3000, (me, userBookId, newItemId) -> userBookService.quickDone(me, newItemId,
				new FinishedOn(LocalDate.of(2026, 11, 1), FinishedPrecision.MONTH)));
	}

	@Test
	void e_두_번_탈퇴하면_한_번만_성공하고_나머지는_401() throws Exception {
		SoftAssertions soft = new SoftAssertions();
		for (int round = 0; round < ROUNDS; round++) {
			Long me = member("wdc-twice-" + round);
			userBookWithLog(me, book(4000 + round));

			List<Object> results = runConcurrently(List.of(() -> memberWithdrawService.withdraw(me),
					() -> memberWithdrawService.withdraw(me)));

			soft.assertThat(results.stream().filter(r -> !(r instanceof Throwable)).count()).as("round %d", round).isEqualTo(1);
			soft.assertThat(results.stream().filter(r -> hasCode(r, ErrorCode.UNAUTHORIZED)).count()).as("round %d %s", round, results).isEqualTo(1);
		}
		soft.assertAll();
	}

	/** 다른 회원들이 같은 책으로 기록하고 담는 중에 탈퇴해도 서로 실패시키지 않고, 남의 데이터는 온전하다 */
	@Test
	void f_탈퇴와_다른_회원들의_요청() throws Exception {
		SoftAssertions soft = new SoftAssertions();
		for (int round = 0; round < ROUNDS; round++) {
			long shared = book(5000 + round);
			long next = itemId(6000 + round);
			book(6000 + round);
			Long before = member("wdc-o1-" + round);
			Long me = member("wdc-me-" + round);
			Long after = member("wdc-o2-" + round);
			long beforeBook = userBookWithLog(before, shared);
			userBookWithLog(me, shared);
			userBookWithLog(after, shared);

			List<Object> results = runConcurrently(List.of(() -> memberWithdrawService.withdraw(me),
					() -> readingLogService.create(before, beforeBook, LocalDate.of(2026, 11, 20),
							new ReadingLogService.Content(null, 50, null)),
					() -> userBookService.addYes24Book(after, next, UserBookStatus.READING)));

			soft.assertThat(results).as("round %d: 모두 성공", round).noneMatch(r -> r instanceof Throwable);
			soft.assertThat(rows(me)).as("round %d", round).isEqualTo("0/0/0");
			soft.assertThat(rows(before)).as("round %d", round).isEqualTo("1/1/2");
			soft.assertThat(rows(after)).as("round %d", round).isEqualTo("2/2/1");
		}
		soft.assertAll();
	}

	// --- 도우미 ---

	private interface OtherRequest {

		Object run(Long memberId, long userBookId, long newItemId);

	}

	private void runRounds(String name, int offset, OtherRequest other) throws Exception {
		SoftAssertions soft = new SoftAssertions();
		int otherSucceeded = 0;
		for (int round = 0; round < ROUNDS; round++) {
			Long me = member("wdc-" + name + "-" + round);
			long userBookId = userBookWithLog(me, book(offset + round));
			long newItemId = itemId(offset + 500 + round);
			book(offset + 500 + round);

			// 짝수 라운드는 탈퇴를, 홀수 라운드는 상대를 조금씩 늦춰 여러 순서가 나오게 한다
			long step = (round / 2) % 10;
			List<Object> results = runConcurrently(
					List.of(delayed(() -> memberWithdrawService.withdraw(me), (round % 2 == 0) ? step * 400 : 0),
							delayed(() -> other.run(me, userBookId, newItemId), (round % 2 == 0) ? 0 : step * 400)));

			Object otherResult = results.get(1);
			otherSucceeded += (otherResult instanceof Throwable) ? 0 : 1;
			soft.assertThat(results.get(0)).as("round %d: 탈퇴는 항상 성공", round).isInstanceOf(Boolean.class);
			soft.assertThat(!(otherResult instanceof Throwable) || hasCode(otherResult, ErrorCode.UNAUTHORIZED)
					|| hasCode(otherResult, ErrorCode.NOT_FOUND))
				.as("round %d: 상대는 성공 또는 401·404 (%s)", round, otherResult)
				.isTrue();
			soft.assertThat(rows(me)).as("round %d: 남은 행이 없다", round).isEqualTo("0/0/0");
			soft.assertThat(memberRepository.existsById(me)).as("round %d", round).isFalse();
		}
		System.out.printf("[withdraw] scenario=%s rounds=%d otherSucceeded=%d%n", name, ROUNDS, otherSucceeded);
		soft.assertAll();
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
	private static List<Object> runConcurrently(List<Callable<Object>> tasks) throws Exception {
		ExecutorService executor = Executors.newFixedThreadPool(tasks.size());
		CountDownLatch ready = new CountDownLatch(tasks.size());
		CountDownLatch start = new CountDownLatch(1);
		try {
			List<Future<Object>> futures = new ArrayList<>();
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

	private static boolean hasCode(Object result, ErrorCode code) {
		return result instanceof BusinessException be && be.getErrorCode() == code;
	}

	private Long member(String oauthId) {
		return memberRepository.save(Member.create("독자", "KAKAO", oauthId)).getId();
	}

	private static long itemId(int n) {
		return 929000000L + n;
	}

	private long book(int n) {
		return insert("book", Map.of("source", "YES24", "isbn13", "978" + String.format("%010d", itemId(n)),
				"yes24_item_id", itemId(n), "created_at", LocalDateTime.of(2026, 1, 1, 0, 0)));
	}

	private long userBookWithLog(Long memberId, long bookId) {
		long userBookId = insert("user_book", Map.of("user_id", memberId, "book_id", bookId, "status", "READING",
				"created_at", LocalDateTime.of(2026, 11, 1, 0, 0)));
		long cycleId = insert("reading_cycle", Map.of("user_book_id", userBookId, "user_id", memberId, "cycle_no", 1,
				"started_at", LocalDate.of(2026, 11, 1)));
		insert("reading_log",
				Map.of("cycle_id", cycleId, "user_id", memberId, "read_date", LocalDate.of(2026, 11, 2)));
		return userBookId;
	}

	private long insert(String table, Map<String, Object> values) {
		return new SimpleJdbcInsert(jdbcTemplate).withTableName(table)
			.usingGeneratedKeyColumns("id")
			.executeAndReturnKey(values)
			.longValue();
	}

	/** 그 회원의 서재/회독/기록 행 수 */
	private String rows(Long memberId) {
		return List.of("user_book", "reading_cycle", "reading_log")
			.stream()
			.map(table -> String.valueOf(jdbcTemplate
				.queryForObject("SELECT COUNT(*) FROM " + table + " WHERE user_id = ?", Integer.class, memberId)))
			.reduce((a, b) -> a + "/" + b)
			.orElseThrow();
	}

}
