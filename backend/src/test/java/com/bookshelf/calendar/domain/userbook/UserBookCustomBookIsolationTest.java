package com.bookshelf.calendar.domain.userbook;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.BDDMockito.given;

import com.bookshelf.calendar.TestcontainersConfiguration;
import com.bookshelf.calendar.domain.book.Book;
import com.bookshelf.calendar.domain.book.BookRepository;
import com.bookshelf.calendar.domain.member.Member;
import com.bookshelf.calendar.domain.member.MemberRepository;
import com.bookshelf.calendar.domain.reading.FinishedOn;
import com.bookshelf.calendar.external.booksearch.BookSearchClient;
import com.bookshelf.calendar.external.booksearch.BookSummary;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.Optional;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.bean.override.mockito.MockitoBean;

/**
 * #34 YES24 담기·빠른 등록이 남의 CUSTOM 책에 연결되지 않는다 (실제 MySQL 8.4, Testcontainers).
 * 1차 방어는 DB CHECK(CUSTOM이면 yes24_item_id NULL), 2차 방어는 조회의 source = YES24 조건이다.
 * 2차 방어만 따로 확인하려고, 한 테스트에서는 CHECK를 잠시 내리고 잘못된 행(CUSTOM + itemId)을 직접 넣는다.
 * BookInfoService 캐시가 컨텍스트에서 공유되므로 테스트마다 서로 다른 itemId를 쓴다.
 */
@SpringBootTest
@Import(TestcontainersConfiguration.class)
class UserBookCustomBookIsolationTest {

	private static final String CHECK_NAME = "chk_book_custom_no_yes24_item_id";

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
		try {
			jdbcTemplate.update("DELETE FROM reading_log");
			jdbcTemplate.update("DELETE FROM reading_cycle");
			jdbcTemplate.update("DELETE FROM user_book");
			jdbcTemplate.update("DELETE FROM book");
			memberRepository.deleteAllInBatch();
		}
		finally {
			// 같은 컨텍스트(같은 MySQL)를 쓰는 다른 테스트 클래스에 CHECK가 내려간 채로 넘어가지 않게 항상 복구한다
			restoreCheck();
		}
	}

	private void restoreCheck() {
		// 삭제가 실패했어도 잘못된 행(CUSTOM + itemId)이 남아 있으면 복구가 실패하므로 그 행만 먼저 지운다
		jdbcTemplate.update("DELETE FROM book WHERE source = 'CUSTOM' AND yes24_item_id IS NOT NULL");
		Integer checks = jdbcTemplate.queryForObject("""
			SELECT COUNT(*) FROM information_schema.TABLE_CONSTRAINTS
			WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'book' AND CONSTRAINT_NAME = ?
			""", Integer.class, CHECK_NAME);
		if (checks == 0) {
			jdbcTemplate.execute("ALTER TABLE book ADD CONSTRAINT " + CHECK_NAME
					+ " CHECK (source <> 'CUSTOM' OR yes24_item_id IS NULL)");
		}
	}

	private Member member(String oauthId) {
		return memberRepository.save(Member.create("독자", "KAKAO", oauthId));
	}

	private void yes24Has(long itemId, String isbn13) {
		given(bookSearchClient.findByItemId(itemId)).willReturn(Optional.of(new BookSummary(itemId, isbn13, "샘플 도서",
				null, null, null, LocalDate.of(2026, 1, 1), null, null, null, null, null, null, null,
				"https://www.yes24.com/product/goods/" + itemId)));
	}

	private Long customBookWithItemIdBypassingCheck(Member owner, long itemId) {
		jdbcTemplate.execute("ALTER TABLE book DROP CHECK " + CHECK_NAME);
		jdbcTemplate.update("""
			INSERT INTO book (source, yes24_item_id, owner_user_id, custom_title, created_at)
			VALUES ('CUSTOM', ?, ?, '남이 직접 입력한 책', NOW())
			""", itemId, owner.getId());
		return jdbcTemplate.queryForObject("SELECT id FROM book WHERE source = 'CUSTOM' AND yes24_item_id = ?",
				Long.class, itemId);
	}

	private Integer userBookCount(Long memberId) {
		return jdbcTemplate.queryForObject("SELECT COUNT(*) FROM user_book WHERE user_id = ?", Integer.class,
				memberId);
	}

	/** 정상 경로 확인용 (CHECK가 있는 실제 상태). 수정 전 코드로도 통과하며, 회귀 검증은 아래 CHECK를 내린 두 테스트가 맡는다 */
	@Test
	void 남의_CUSTOM_책이_있어도_YES24_담기는_새_YES24_책에_연결된다() {
		Member other = member("other");
		Book othersCustom = bookRepository.save(Book.ofCustom(other, "남이 직접 입력한 책", null, null, null));
		Long me = member("me").getId();
		yes24Has(934001L, "9788936434120");

		UserBookService.Added added = userBookService.addYes24Book(me, 934001L, UserBookStatus.WISH);

		assertThat(added.bookId()).isNotEqualTo(othersCustom.getId());
		assertThat(jdbcTemplate.queryForObject("SELECT source FROM book WHERE id = ?", String.class, added.bookId()))
			.isEqualTo("YES24");
		assertThat(jdbcTemplate.queryForObject("SELECT COUNT(*) FROM user_book WHERE book_id = ?", Integer.class,
				othersCustom.getId())).isZero();
	}

	@Test
	void CHECK가_없어_CUSTOM_행에_itemId가_있어도_담기는_그_책에_연결되지_않는다() {
		Member other = member("other");
		Long othersCustomId = customBookWithItemIdBypassingCheck(other, 934002L);
		Long me = member("me").getId();
		yes24Has(934002L, "9788936434137");

		// 같은 itemId의 YES24 행은 uk_book_yes24_item_id 때문에 만들 수 없다 → 연결 대신 거절
		assertThatThrownBy(() -> userBookService.addYes24Book(me, 934002L, UserBookStatus.WISH))
			.hasStackTraceContaining("uk_book_yes24_item_id");

		assertThat(userBookCount(me)).isZero();
		assertThat(jdbcTemplate.queryForObject("SELECT COUNT(*) FROM user_book WHERE book_id = ?", Integer.class,
				othersCustomId)).isZero();
	}

	@Test
	void CHECK가_없어_CUSTOM_행에_itemId가_있어도_빠른_등록은_그_책에_연결되지_않는다() {
		Member other = member("other");
		Long othersCustomId = customBookWithItemIdBypassingCheck(other, 934003L);
		Long me = member("me").getId();
		yes24Has(934003L, "9788936434144");

		assertThatThrownBy(() -> userBookService.quickDone(me, 934003L,
				FinishedOn.ofMonth(YearMonth.of(2026, 1))))
			.hasStackTraceContaining("uk_book_yes24_item_id");

		assertThat(userBookCount(me)).isZero();
		assertThat(jdbcTemplate.queryForObject("SELECT COUNT(*) FROM user_book WHERE book_id = ?", Integer.class,
				othersCustomId)).isZero();
	}

}
