package com.bookshelf.calendar.domain.userbook;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.BDDMockito.given;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;

import com.bookshelf.calendar.TestcontainersConfiguration;
import com.bookshelf.calendar.common.error.BusinessException;
import com.bookshelf.calendar.common.error.ErrorCode;
import com.bookshelf.calendar.domain.book.Book;
import com.bookshelf.calendar.domain.book.BookRepository;
import com.bookshelf.calendar.domain.member.Member;
import com.bookshelf.calendar.domain.member.MemberRepository;
import com.bookshelf.calendar.external.booksearch.BookSearchClient;
import com.bookshelf.calendar.external.booksearch.BookSummary;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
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
import org.springframework.test.context.bean.override.mockito.MockitoBean;

/**
 * 서재 담기 동시 요청 (실제 MySQL 8.4, Testcontainers). 두 스레드를 CountDownLatch로 같은 순간에 출발시킨다.
 * 새 책 경우에는 가짜 YES24 응답을 늦춰 두 요청이 모두 "book 없음"을 본 뒤 INSERT 경쟁을 하게 만든다.
 * BookInfoService 캐시가 컨텍스트에서 공유되므로 테스트마다 서로 다른 itemId를 쓴다.
 */
@SpringBootTest
@Import(TestcontainersConfiguration.class)
class UserBookServiceConcurrencyTest {

	private static final long YES24_DELAY_MILLIS = 300;

	@Autowired
	UserBookService userBookService;

	@Autowired
	BookRepository bookRepository;

	@Autowired
	MemberRepository memberRepository;

	@Autowired
	JdbcTemplate jdbcTemplate;

	@MockitoBean
	BookSearchClient bookSearchClient;

	@AfterEach
	void cleanUp() {
		jdbcTemplate.update("DELETE FROM user_book");
		jdbcTemplate.update("DELETE FROM book");
		memberRepository.deleteAllInBatch();
	}

	private Long member(String oauthId) {
		return memberRepository.save(Member.create("독자", "KAKAO", oauthId)).getId();
	}

	private static BookSummary book(long itemId, String isbn13) {
		return new BookSummary(itemId, isbn13, "샘플 도서", null, null, null, LocalDate.of(2026, 1, 1), null, null, null,
				null, null, null, null, "https://www.yes24.com/product/goods/" + itemId);
	}

	private void slowYes24(long itemId, String isbn13) {
		given(bookSearchClient.findByItemId(itemId)).willAnswer(invocation -> {
			Thread.sleep(YES24_DELAY_MILLIS);
			return Optional.of(book(itemId, isbn13));
		});
	}

	/** 결과: 성공이면 Added, 실패면 그 예외 */
	private List<Object> runConcurrently(List<Long> memberIds, long itemId) throws Exception {
		int threads = memberIds.size();
		ExecutorService executor = Executors.newFixedThreadPool(threads);
		CountDownLatch ready = new CountDownLatch(threads);
		CountDownLatch start = new CountDownLatch(1);
		List<Future<UserBookService.Added>> futures = new ArrayList<>();
		try {
			for (Long memberId : memberIds) {
				futures.add(executor.submit(() -> {
					ready.countDown();
					start.await();
					return userBookService.addYes24Book(memberId, itemId, UserBookStatus.WISH);
				}));
			}
			assertThat(ready.await(10, TimeUnit.SECONDS)).isTrue();
			start.countDown();

			List<Object> results = new ArrayList<>();
			for (Future<UserBookService.Added> future : futures) {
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

	private static long successes(List<Object> results) {
		return results.stream().filter(UserBookService.Added.class::isInstance).count();
	}

	private static long alreadyInShelf(List<Object> results) {
		return results.stream()
			.filter(r -> r instanceof BusinessException be && be.getErrorCode() == ErrorCode.ALREADY_IN_SHELF)
			.count();
	}

	private int count(String sql) {
		return jdbcTemplate.queryForObject(sql, Integer.class);
	}

	@Test
	void 이미_있는_책을_같은_사용자가_동시에_2번_담으면_하나는_성공_하나는_ALREADY_IN_SHELF() throws Exception {
		Long memberId = member("conc-existing");
		bookRepository.save(Book.ofYes24("9780000140019", 914000001L));

		List<Object> results = runConcurrently(List.of(memberId, memberId), 914000001L);

		assertThat(results).as("예상하지 못한 예외(500으로 이어짐)가 없어야 한다")
			.allMatch(r -> r instanceof UserBookService.Added
					|| (r instanceof BusinessException be && be.getErrorCode() == ErrorCode.ALREADY_IN_SHELF));
		assertThat(successes(results)).isEqualTo(1);
		assertThat(alreadyInShelf(results)).isEqualTo(1);
		assertThat(count("SELECT COUNT(*) FROM book")).isEqualTo(1);
		assertThat(count("SELECT COUNT(*) FROM user_book")).isEqualTo(1);
	}

	@Test
	void 새_책을_같은_사용자가_동시에_2번_담으면_하나는_성공_하나는_ALREADY_IN_SHELF이고_YES24는_1번() throws Exception {
		Long memberId = member("conc-new");
		slowYes24(914000002L, "9780000140026");

		List<Object> results = runConcurrently(List.of(memberId, memberId), 914000002L);

		assertThat(results).as("예상하지 못한 예외(500으로 이어짐)가 없어야 한다")
			.allMatch(r -> r instanceof UserBookService.Added
					|| (r instanceof BusinessException be && be.getErrorCode() == ErrorCode.ALREADY_IN_SHELF));
		assertThat(successes(results)).isEqualTo(1);
		assertThat(alreadyInShelf(results)).isEqualTo(1);
		assertThat(count("SELECT COUNT(*) FROM book")).isEqualTo(1);
		assertThat(count("SELECT COUNT(*) FROM user_book")).isEqualTo(1);
		// BookInfoService 캐시가 진행 중인 로딩을 함께 기다린다 (single-flight)
		verify(bookSearchClient, times(1)).findByItemId(914000002L);
	}

	@Test
	void 서로_다른_사용자가_같은_새_책을_동시에_담으면_둘_다_성공하고_book은_1행() throws Exception {
		Long first = member("conc-user-1");
		Long second = member("conc-user-2");
		slowYes24(914000003L, "9780000140033");

		List<Object> results = runConcurrently(List.of(first, second), 914000003L);

		assertThat(results).allMatch(UserBookService.Added.class::isInstance);
		assertThat(results).extracting(r -> ((UserBookService.Added) r).bookId()).containsOnly(
				bookRepository.findByYes24ItemId(914000003L).orElseThrow().getId());
		assertThat(count("SELECT COUNT(*) FROM book")).isEqualTo(1);
		assertThat(count("SELECT COUNT(*) FROM user_book")).isEqualTo(2);
	}

}
