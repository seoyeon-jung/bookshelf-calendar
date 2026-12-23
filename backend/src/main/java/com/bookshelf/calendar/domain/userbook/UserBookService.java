package com.bookshelf.calendar.domain.userbook;

import com.bookshelf.calendar.common.error.BusinessException;
import com.bookshelf.calendar.common.error.ErrorCode;
import com.bookshelf.calendar.domain.book.Book;
import com.bookshelf.calendar.domain.book.BookRepository;
import com.bookshelf.calendar.domain.book.BookSource;
import com.bookshelf.calendar.domain.book.info.BookInfo;
import com.bookshelf.calendar.domain.book.info.BookInfoService;
import com.bookshelf.calendar.domain.member.MemberRepository;
import com.bookshelf.calendar.domain.reading.CurrentCycle;
import com.bookshelf.calendar.domain.reading.FinishedOn;
import com.bookshelf.calendar.domain.reading.ReadingCycle;
import com.bookshelf.calendar.domain.reading.ReadingCycleRepository;
import com.bookshelf.calendar.external.booksearch.BookSummary;
import java.time.Clock;
import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import java.util.regex.Pattern;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * 서재에 YES24 책 담기. book에는 식별자(isbn13, yes24_item_id)만 저장하고 상품 정보는 저장하지 않는다.
 * <p>
 * 이 클래스에는 일부러 @Transactional을 걸지 않는다 (MemberService.findOrCreate와 같은 이유).
 * <ul>
 * <li>YES24 확인(최대 수 초)을 트랜잭션 밖에서 해서 외부 호출 동안 DB 커넥션을 잡지 않는다</li>
 * <li>book INSERT, user_book INSERT는 각각 짧은 트랜잭션이다. UNIQUE 위반은 그 트랜잭션이 롤백된 뒤 밖에서 잡고,
 * 새 트랜잭션에서 다시 읽어 상대가 커밋한 행을 본다. 같은 트랜잭션 안에서 잡으면 rollback-only라 커밋 때 실패한다</li>
 * <li>user_book이 409로 끝나도 앞에서 만든 book 행은 남는다. 식별자만 있는 행이고 다음 요청에서 재사용된다</li>
 * <li>READING으로 담으면 같은 트랜잭션에서 회독 1(started_at = 오늘 KST)도 만든다 (#16)</li>
 * <li>READING으로 담을 때는 그 트랜잭션의 첫 쿼리로 users 행을 잠그고(ReadingLimitGuard) 10권 제한을 확인한다 (#18).
 * YES24 확인과 book 단계는 락 밖이다</li>
 * </ul>
 */
@Service
public class UserBookService {

	/** 일반 도서 ISBN13 (978/979). 달력·굿즈 제외 */
	private static final Pattern BOOK_ISBN13 = Pattern.compile("97[89]\\d{10}");

	/** 빠른 등록에서 받는 가장 이른 완독 시점 (2000-01) */
	static final LocalDate QUICK_DONE_MIN_DATE = LocalDate.of(2000, 1, 1);

	private final BookRepository bookRepository;
	private final UserBookRepository userBookRepository;
	private final MemberRepository memberRepository;
	private final BookInfoService bookInfoService;
	private final ReadingCycleRepository readingCycleRepository;
	private final ReadingLimitGuard readingLimitGuard;
	private final Clock clock;
	private final TransactionTemplate transactionTemplate;

	public UserBookService(BookRepository bookRepository, UserBookRepository userBookRepository,
			MemberRepository memberRepository, BookInfoService bookInfoService,
			ReadingCycleRepository readingCycleRepository, ReadingLimitGuard readingLimitGuard, Clock clock,
			PlatformTransactionManager transactionManager) {
		this.bookRepository = bookRepository;
		this.userBookRepository = userBookRepository;
		this.memberRepository = memberRepository;
		this.bookInfoService = bookInfoService;
		this.readingCycleRepository = readingCycleRepository;
		this.readingLimitGuard = readingLimitGuard;
		this.clock = clock;
		this.transactionTemplate = new TransactionTemplate(transactionManager);
	}

	/** 담기 결과 (상품 정보 없음) */
	public record Added(Long userBookId, Long bookId, long itemId, UserBookStatus status) {
	}

	/**
	 * @param memberId 로그인 사용자 (요청 값이 아니라 세션에서)
	 * @param status WISH 또는 READING
	 * @throws BusinessException BOOK_NOT_FOUND(없는 상품·978/979 아님), ALREADY_IN_SHELF(이미 담음),
	 * READING_LIMIT_EXCEEDED(READING 10권. 이미 담은 책이면 ALREADY_IN_SHELF가 우선), BOOK_SEARCH_RATE_LIMITED·BOOK_SEARCH_UNAVAILABLE(YES24 한도·장애)
	 */
	public Added addYes24Book(Long memberId, long itemId, UserBookStatus status) {
		if (status != UserBookStatus.WISH && status != UserBookStatus.READING) {
			throw new IllegalArgumentException("처음 담을 때 상태는 WISH 또는 READING입니다.");
		}
		Optional<Book> existing = bookRepository.findBySourceAndYes24ItemId(BookSource.YES24, itemId);
		// 이미 담은 책이면 YES24를 부르지 않고 바로 409. 정확성은 아래 UNIQUE 제약이 보장하고 이것은 지름길이다
		if (existing.isPresent() && userBookRepository.existsByUserIdAndBookId(memberId, existing.get().getId())) {
			throw new BusinessException(ErrorCode.ALREADY_IN_SHELF);
		}
		Long bookId = existing.map(Book::getId).orElseGet(() -> findOrCreateBook(itemId, confirmIsbn13(itemId)));
		UserBook userBook = createUserBook(memberId, bookId, status);
		return new Added(userBook.getId(), bookId, itemId, userBook.getStatus());
	}

	/** 빠른 등록 결과 (상품 정보 없음). fromWish: 위시리스트에 있던 책을 전환했는지 */
	public record QuickDone(Long userBookId, Long bookId, long itemId, UserBookStatus status, CurrentCycle currentCycle,
			boolean fromWish) {
	}

	/**
	 * 올해 읽은 책 빠른 등록 (기획서 4.8, #37): DONE + 회독 1(started_at 없음, 완독 시점 = finishedOn). 하루 기록은 만들지 않는다.
	 * 서재에 없으면 새로 담고, WISH면 DONE으로 전환한다. READING·PAUSED·DONE이면 409 (상태 변경·재독은 기존 API로).
	 * READING이 되지 않으므로 10권 제한과 관계없다.
	 * <p>
	 * book 단계(YES24 확인, insert-or-get)는 담기와 같은 경로로 트랜잭션 밖에서 한다.
	 * @param memberId 로그인 사용자 (세션에서)
	 * @throws BusinessException INVALID_REQUEST(완독 시점이 2000-01-01 이전이거나 오늘(KST) 이후. 이 검사는 YES24·DB보다 먼저),
	 * ALREADY_IN_SHELF(WISH 아닌 상태로 이미 담음), BOOK_NOT_FOUND·BOOK_SEARCH_RATE_LIMITED·BOOK_SEARCH_UNAVAILABLE(담기와 같음)
	 */
	public QuickDone quickDone(Long memberId, long itemId, FinishedOn finishedOn) {
		if (finishedOn.date().isBefore(QUICK_DONE_MIN_DATE) || finishedOn.date().isAfter(LocalDate.now(clock))) {
			// MONTH는 date가 그 달 1일이라 "그 달 1일 > 오늘"이 곧 "미래 달"이다. YEAR(1월 1일)도 같은 이유로 "미래 연도"다
			throw new BusinessException(ErrorCode.INVALID_REQUEST);
		}
		Long bookId = bookRepository.findBySourceAndYes24ItemId(BookSource.YES24, itemId)
			.map(Book::getId)
			.orElseGet(() -> findOrCreateBook(itemId, confirmIsbn13(itemId)));
		try {
			return transactionTemplate.execute(tx -> quickDoneInTransaction(memberId, bookId, itemId, finishedOn));
		}
		catch (DataIntegrityViolationException e) {
			// 트랜잭션은 이미 롤백됐다. 상대가 커밋한 같은 (user, book)이 있으면 409, 아니면(FK 위반 등) 그대로
			if (userBookRepository.existsByUserIdAndBookId(memberId, bookId)) {
				throw new BusinessException(ErrorCode.ALREADY_IN_SHELF);
			}
			throw e;
		}
	}

	/**
	 * 락: users 행을 이 트랜잭션의 첫 쿼리로 잠근 뒤(10권 확인은 하지 않고 락만) user_book을 잠근다 (users → user_book 순서 규칙).
	 * 상태 변경·재독·삭제·기록하기도 users를 먼저 잠그므로 같은 사용자의 요청은 users에서 한 줄로 선다. 락 없이 측정하면
	 * WISH 동시 빠른 등록은 회독 INSERT의 FK 공유락 순환으로 데드락(500), 삭제와 겹치면 지워진 user_book을 가리키는 회독 INSERT로
	 * FK 위반(500), 먼저 커밋된 WISH 담기를 못 보고 INSERT하다 409가 났다 (#37 재현).
	 * WISH 담기(락 없음)도 user_book INSERT의 FK 검사로 users에 공유락을 걸어, 이 쓰기 락과 순서가 정해진다.
	 */
	private QuickDone quickDoneInTransaction(Long memberId, Long bookId, long itemId, FinishedOn finishedOn) {
		readingLimitGuard.lock(memberId);
		Optional<UserBook> existing = userBookRepository.findByUserIdAndBookId(memberId, bookId);
		UserBook userBook;
		boolean fromWish = existing.isPresent();
		if (fromWish) {
			userBook = existing.get();
			if (userBook.getStatus() != UserBookStatus.WISH) {
				throw new BusinessException(ErrorCode.ALREADY_IN_SHELF);
			}
			userBook.completeFromWish();
		}
		else {
			userBook = userBookRepository.saveAndFlush(UserBook.create(memberRepository.getReferenceById(memberId),
					bookRepository.getReferenceById(bookId), UserBookStatus.DONE));
		}
		ReadingCycle cycle = readingCycleRepository.saveAndFlush(ReadingCycle.finished(userBook, 1, finishedOn));
		return new QuickDone(userBook.getId(), bookId, itemId, userBook.getStatus(), CurrentCycle.from(cycle),
				fromWish);
	}

	/** 처음 보는 itemId를 YES24(캐시 경유)로 확인하고 서버가 isbn13을 정한다. 클라이언트가 보낸 isbn13은 쓰지 않는다 */
	private String confirmIsbn13(long itemId) {
		BookInfo info = bookInfoService.findAll(List.of(itemId)).get(itemId);
		return switch (info) {
			case BookInfo.Found(BookSummary book) when book.itemId() == itemId && book.isbn13() != null
					&& BOOK_ISBN13.matcher(book.isbn13()).matches() -> book.isbn13();
			case BookInfo.Found found -> throw new BusinessException(ErrorCode.BOOK_NOT_FOUND);
			case BookInfo.Missing(BookInfo.MissingReason reason) -> throw new BusinessException(switch (reason) {
				case NOT_FOUND -> ErrorCode.BOOK_NOT_FOUND;
				case RATE_LIMITED -> ErrorCode.BOOK_SEARCH_RATE_LIMITED;
				// PENDING은 findCached에서만 나온다 (여기서는 findAll이라 오지 않음)
				case UNAVAILABLE, TIMEOUT, PENDING -> ErrorCode.BOOK_SEARCH_UNAVAILABLE;
			});
		};
	}

	/**
	 * save는 리포지토리 자체 트랜잭션에서 끝난다. 같은 새 책을 동시에 넣으면 uk_book_yes24_item_id가 하나만 통과시키고,
	 * 나머지는 상대 커밋 후 위반을 받아 새 트랜잭션에서 그 행을 다시 읽어 재사용한다.
	 */
	private Long findOrCreateBook(long itemId, String isbn13) {
		try {
			return bookRepository.save(Book.ofYes24(isbn13, itemId)).getId();
		}
		catch (DataIntegrityViolationException e) {
			return bookRepository.findBySourceAndYes24ItemId(BookSource.YES24, itemId)
				.map(Book::getId)
				.orElseThrow(() -> e);
		}
	}

	/**
	 * user_book INSERT를 짧은 트랜잭션으로. 위반이 나면 그 트랜잭션은 롤백된 상태로 밖으로 나오고,
	 * 새 트랜잭션에서 같은 (user, book)이 있는지 다시 확인해 있으면 409, 아니면(FK 위반 등) 그대로 던진다.
	 * TransactionTemplate을 쓰는 이유: 같은 클래스의 @Transactional 메서드를 직접 부르면 프록시를 거치지 않아 적용되지 않는다.
	 * READING이면 회독 1도 같은 트랜잭션에서 만든다 (user_book만 남고 회독이 없는 READING이 생기지 않게).
	 * <p>
	 * READING이면 먼저 users 행을 잠근다 (트랜잭션의 첫 쿼리, INSERT의 FK 공유락보다 먼저). 그다음 이미 담은 책인지 확인해
	 * ALREADY_IN_SHELF를 10권 초과보다 우선한다: 이미 담은 책은 한 권을 멈춰도 담을 수 없어 "멈춤으로 바꿔주세요"는 틀린 안내다.
	 */
	private UserBook createUserBook(Long memberId, Long bookId, UserBookStatus status) {
		try {
			return transactionTemplate.execute(tx -> {
				if (status == UserBookStatus.READING) {
					ReadingLimitGuard.LockedMember locked = readingLimitGuard.lock(memberId);
					if (userBookRepository.existsByUserIdAndBookId(memberId, bookId)) {
						throw new BusinessException(ErrorCode.ALREADY_IN_SHELF);
					}
					locked.checkReadingLimit();
				}
				UserBook userBook = userBookRepository.saveAndFlush(UserBook.create(
						memberRepository.getReferenceById(memberId), bookRepository.getReferenceById(bookId), status));
				if (status == UserBookStatus.READING) {
					readingCycleRepository.save(ReadingCycle.start(userBook, 1, LocalDate.now(clock)));
				}
				return userBook;
			});
		}
		catch (DataIntegrityViolationException e) {
			if (userBookRepository.existsByUserIdAndBookId(memberId, bookId)) {
				throw new BusinessException(ErrorCode.ALREADY_IN_SHELF);
			}
			// WISH는 users를 먼저 잠그지 않아, 탈퇴한 회원이면 user_book의 FK 위반으로 드러난다 (#124)
			if (!memberRepository.existsById(memberId)) {
				throw new BusinessException(ErrorCode.UNAUTHORIZED);
			}
			throw e;
		}
	}

}
