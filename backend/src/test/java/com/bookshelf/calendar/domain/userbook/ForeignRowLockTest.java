package com.bookshelf.calendar.domain.userbook;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.bookshelf.calendar.TestcontainersConfiguration;
import com.bookshelf.calendar.domain.member.Member;
import com.bookshelf.calendar.domain.member.MemberRepository;
import com.bookshelf.calendar.external.booksearch.BookSearchClient;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.HashMap;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import java.util.concurrent.atomic.AtomicReference;
import java.util.function.BiFunction;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.simple.SimpleJdbcInsert;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * #35 남의 userBookId로 요청해도 주인의 user_book 행을 잠그지 않는다 (실제 MySQL 8.4, Testcontainers).
 * 남의 요청 트랜잭션을 열어 둔 채로 다른 커넥션의 FOR UPDATE NOWAIT와 주인 요청의 대기 여부를 본다.
 * 첫 테스트는 락이 걸리는 기존 조회(findByIdAndUserId)로 측정 결과를 고정해, 아래 테스트가 락을 감지할 수 있음을 보인다.
 * 테스트 구성(@MockitoBean BookSearchClient 하나)은 다른 동시성 테스트와 같게 두어 컨텍스트를 공유한다.
 */
@SpringBootTest
@Import(TestcontainersConfiguration.class)
class ForeignRowLockTest {

	@Autowired
	UserBookRepository userBookRepository;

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
		jdbcTemplate.update("DELETE FROM reading_log");
		jdbcTemplate.update("DELETE FROM reading_cycle");
		jdbcTemplate.update("DELETE FROM user_book");
		jdbcTemplate.update("DELETE FROM book");
		memberRepository.deleteAllInBatch();
	}

	private Long member(String oauthId) {
		return memberRepository.save(Member.create("독자", "KAKAO", oauthId)).getId();
	}

	private long insert(String table, Map<String, Object> values) {
		return new SimpleJdbcInsert(jdbcTemplate).withTableName(table)
			.usingGeneratedKeyColumns("id")
			.executeAndReturnKey(values)
			.longValue();
	}

	/** 주인의 READING 서재 항목 (회독 1 포함) */
	private long readingUserBook(Long ownerId, long itemId) {
		long bookId = insert("book", Map.of("source", "YES24", "isbn13", "978" + String.format("%010d", itemId),
				"yes24_item_id", itemId, "created_at", LocalDateTime.of(2026, 1, 1, 0, 0)));
		long userBookId = insert("user_book", Map.of("user_id", ownerId, "book_id", bookId, "status", "READING",
				"created_at", LocalDateTime.of(2026, 11, 1, 0, 0)));
		Map<String, Object> cycle = new HashMap<>();
		cycle.put("user_book_id", userBookId);
		cycle.put("user_id", ownerId);
		cycle.put("cycle_no", 1);
		cycle.put("started_at", LocalDate.of(2026, 11, 3));
		insert("reading_cycle", cycle);
		return userBookId;
	}

	/**
	 * 다른 커넥션에서 그 행을 FOR UPDATE NOWAIT로 잠가 본다. 이미 누가 잠갔으면 기다리지 않고 바로 실패한다.
	 * (Testcontainers의 test 사용자는 performance_schema.data_locks를 읽을 권한이 없어 이 방식으로 락 유무를 본다)
	 */
	private boolean rowLockedByOther(long userBookId) {
		try {
			new TransactionTemplate(transactionManager).executeWithoutResult(tx -> jdbcTemplate
				.queryForList("SELECT id FROM user_book WHERE id = ? FOR UPDATE NOWAIT", Long.class, userBookId));
			return false;
		}
		catch (DataAccessException e) {
			assertThat(e).hasStackTraceContaining("NOWAIT");
			return true;
		}
	}

	/**
	 * 남(attacker)이 주인의 userBookId로 lookup을 부른 트랜잭션을 열어 둔 채 body를 실행한다.
	 * @return 남의 조회 결과 (트랜잭션 종료 후)
	 */
	private Optional<UserBook> whileForeignLookupHeld(BiFunction<Long, Long, Optional<UserBook>> lookup, long userBookId,
			Long attackerId, ThrowingRunnable body) throws Exception {
		ExecutorService executor = Executors.newSingleThreadExecutor();
		CountDownLatch looked = new CountDownLatch(1);
		CountDownLatch release = new CountDownLatch(1);
		AtomicReference<Optional<UserBook>> result = new AtomicReference<>();
		try {
			Future<?> holder = executor.submit(() -> new TransactionTemplate(transactionManager).executeWithoutResult(tx -> {
				result.set(lookup.apply(userBookId, attackerId));
				looked.countDown();
				try {
					release.await(30, TimeUnit.SECONDS);
				}
				catch (InterruptedException e) {
					Thread.currentThread().interrupt();
				}
			}));
			assertThat(looked.await(10, TimeUnit.SECONDS)).isTrue();
			body.run();
			release.countDown();
			holder.get(10, TimeUnit.SECONDS);
			return result.get();
		}
		finally {
			// 단언이 실패해도 락을 쥔 트랜잭션이 끝난 뒤 정리 DELETE가 돌게 기다린다 (다음 테스트 오염 방지)
			release.countDown();
			executor.shutdown();
			executor.awaitTermination(10, TimeUnit.SECONDS);
		}
	}

	@FunctionalInterface
	private interface ThrowingRunnable {

		void run() throws Exception;

	}

	private Future<UserBookStatusService.Changed> ownerPauses(ExecutorService executor, Long ownerId, long userBookId) {
		return executor.submit(() -> userBookStatusService.changeStatus(ownerId, userBookId, UserBookStatus.PAUSED));
	}

	@Test
	void 측정_고정_바로_FOR_UPDATE하면_남의_id_요청도_주인_행을_잠가_주인이_기다린다() throws Exception {
		Long owner = member("lock-owner-1");
		Long attacker = member("lock-attacker-1");
		long userBookId = readingUserBook(owner, 935001L);
		ExecutorService executor = Executors.newSingleThreadExecutor();
		try {
			Optional<UserBook> found = whileForeignLookupHeld(userBookRepository::findByIdAndUserId, userBookId,
					attacker, () -> {
						assertThat(rowLockedByOther(userBookId)).as("남의 요청이 주인 행을 잠금").isTrue();
						Future<UserBookStatusService.Changed> ownerRequest = ownerPauses(executor, owner, userBookId);
						assertThatThrownBy(() -> ownerRequest.get(1, TimeUnit.SECONDS)).as("주인 요청은 락 대기")
							.isInstanceOf(TimeoutException.class);
					});
			assertThat(found).as("남에게는 404와 같은 empty").isEmpty();
		}
		finally {
			// 락이 풀린 뒤 끝나는 주인 요청을 끊지 않고 기다린다 (정리 DELETE와 겹치지 않게)
			executor.shutdown();
			assertThat(executor.awaitTermination(10, TimeUnit.SECONDS)).isTrue();
		}
	}

	@Test
	void findOwnedForUpdate는_남의_id_요청에_주인_행을_잠그지_않아_주인이_기다리지_않는다() throws Exception {
		Long owner = member("lock-owner-2");
		Long attacker = member("lock-attacker-2");
		long userBookId = readingUserBook(owner, 935002L);
		ExecutorService executor = Executors.newSingleThreadExecutor();
		try {
			Optional<UserBook> found = whileForeignLookupHeld(userBookRepository::findOwnedForUpdate, userBookId,
					attacker, () -> {
						assertThat(rowLockedByOther(userBookId)).as("남의 요청은 주인 행을 잠그지 않음").isFalse();
						UserBookStatusService.Changed changed = ownerPauses(executor, owner, userBookId).get(5,
								TimeUnit.SECONDS);
						assertThat(changed.status()).isEqualTo(UserBookStatus.PAUSED);
					});
			assertThat(found).as("남에게는 404와 같은 empty").isEmpty();
		}
		finally {
			executor.shutdown();
			executor.awaitTermination(10, TimeUnit.SECONDS);
		}
	}

	@Test
	void findOwnedForUpdate는_내_항목이면_잠근다() throws Exception {
		Long owner = member("lock-owner-3");
		long userBookId = readingUserBook(owner, 935003L);

		Optional<UserBook> found = whileForeignLookupHeld(userBookRepository::findOwnedForUpdate, userBookId, owner,
				() -> assertThat(rowLockedByOther(userBookId)).as("내 요청은 내 행을 잠금").isTrue());

		assertThat(found).isPresent();
	}

	@Test
	void findOwnedForUpdate는_없는_id면_empty다() {
		Long owner = member("lock-owner-4");

		Optional<UserBook> found = new TransactionTemplate(transactionManager)
			.execute(tx -> userBookRepository.findOwnedForUpdate(Long.MAX_VALUE, owner));

		assertThat(found).isEmpty();
	}

}
