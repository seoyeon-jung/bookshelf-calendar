package com.bookshelf.calendar.domain.userbook;

import com.bookshelf.calendar.external.booksearch.BookSummary;
import com.bookshelf.calendar.domain.reading.CalendarQueryService;
import com.bookshelf.calendar.common.error.ErrorCode;
import com.bookshelf.calendar.common.error.BusinessException;
import com.bookshelf.calendar.domain.book.BookSource;
import com.bookshelf.calendar.domain.book.info.BookInfo;
import com.bookshelf.calendar.domain.book.info.BookInfoService;
import com.bookshelf.calendar.domain.reading.CurrentCycle;
import com.bookshelf.calendar.domain.reading.ReadingCycleRepository;
import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.springframework.data.domain.Limit;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * 내 서재 목록. DB 조회와 도서 정보(YES24) 조회를 나눈다.
 * <ul>
 * <li>짧은 읽기 전용 트랜잭션에서 쿼리 2번(서재 DTO, 현재 회독 IN 조회)으로 스냅샷을 만든다. 책 수와 관계없이 쿼리 수는 같다</li>
 * <li>트랜잭션이 끝난 뒤 BookInfoService로 모아서 조회한다. 외부 호출(최대 lookup-timeout)을 기다리는 동안 DB 커넥션을 잡지 않는다 (#13 원칙)</li>
 * <li>CUSTOM 책은 YES24를 부르지 않고 bookInfo를 비운다</li>
 * </ul>
 */
@Service
public class ShelfQueryService {

	/** 페이지 없이 최대 100권 (BookInfoService 한 번 조회 한도와 같다). 넘으면 그때 페이지를 추가한다 */
	static final int MAX_ITEMS = 100;

	private final UserBookRepository userBookRepository;
	private final ReadingCycleRepository readingCycleRepository;
	private final BookInfoService bookInfoService;
	private final TransactionTemplate readOnlyTransaction;

	public ShelfQueryService(UserBookRepository userBookRepository, ReadingCycleRepository readingCycleRepository,
			BookInfoService bookInfoService, PlatformTransactionManager transactionManager) {
		this.userBookRepository = userBookRepository;
		this.readingCycleRepository = readingCycleRepository;
		this.bookInfoService = bookInfoService;
		this.readOnlyTransaction = new TransactionTemplate(transactionManager);
		this.readOnlyTransaction.setReadOnly(true);
	}

	/**
	 * @param currentCycle 회독이 없으면(WISH) null
	 * @param bookInfo YES24 조회 결과. CUSTOM 책이면 null
	 */
	public record ShelfItem(ShelfRow row, CurrentCycle currentCycle, BookInfo bookInfo) {
	}

	private record Snapshot(List<ShelfRow> rows, Map<Long, CurrentCycle> cycles) {
	}

	/**
	 * @param memberId 로그인 사용자 (세션에서)
	 * @param status null이면 전체
	 */
	public List<ShelfItem> findMyShelf(Long memberId, UserBookStatus status) {
		return findMyShelf(memberId, status, false);
	}

	/**
	 * @param deferInfo true면 캐시에 있는 도서 정보만 담고 나머지는 PENDING으로 바로 돌려준다 (#98 점진 로딩).
	 * 화면은 PENDING 책을 {@link #findBookInfos}로 나눠 채운다
	 */
	public List<ShelfItem> findMyShelf(Long memberId, UserBookStatus status, boolean deferInfo) {
		Snapshot snapshot = readOnlyTransaction.execute(tx -> readSnapshot(memberId, status));

		List<Long> itemIds = snapshot.rows()
			.stream()
			.filter(row -> row.source() == BookSource.YES24 && row.itemId() != null)
			.map(ShelfRow::itemId)
			.distinct()
			.toList();
		Map<Long, BookInfo> infos = itemIds.isEmpty() ? Map.of()
				: deferInfo ? bookInfoService.findCached(itemIds) : bookInfoService.findAll(itemIds);

		return snapshot.rows()
			.stream()
			.map(row -> new ShelfItem(row, snapshot.cycles().get(row.userBookId()),
					(row.itemId() == null) ? null : infos.get(row.itemId())))
			.toList();
	}

	/** 한 번에 채울 수 있는 책 수 (#98). YES24 초당 10건에 맞춰 화면이 10권씩 차례로 요청한다 */
	public static final int MAX_INFO_ITEMS = 10;

	/** 도서 정보 1권 (#98). heightLevel은 쪽수로 정한 책 분량 단계 (연간 책장·달력과 같은 규칙) */
	public record BookInfoItem(Long userBookId, BookInfo bookInfo, int heightLevel) {
	}

	/**
	 * 내 서재 항목들의 도서 정보를 YES24(캐시 경유)로 채운다 (#98 점진 로딩의 두 번째 요청). findAll처럼 기다린다.
	 * 남의 id·없는 id·CUSTOM 책은 결과에서 빠진다 (있는지 드러내지 않음). 순서는 요청한 id 순서
	 * @param userBookIds 1~{@value #MAX_INFO_ITEMS}개 (중복은 한 번)
	 * @throws BusinessException INVALID_REQUEST (비었거나 너무 많음)
	 */
	public List<BookInfoItem> findBookInfos(Long memberId, List<Long> userBookIds) {
		List<Long> ids = userBookIds.stream().distinct().toList();
		if (ids.isEmpty() || ids.size() > MAX_INFO_ITEMS) {
			throw new BusinessException(ErrorCode.INVALID_REQUEST);
		}
		Map<Long, ShelfRow> rows = readOnlyTransaction.execute(tx -> userBookRepository.findShelfByIds(memberId, ids))
			.stream()
			.filter(row -> row.source() == BookSource.YES24 && row.itemId() != null)
			.collect(Collectors.toMap(ShelfRow::userBookId, Function.identity()));
		if (rows.isEmpty()) {
			return List.of();
		}
		Map<Long, BookInfo> infos = bookInfoService
			.findAll(rows.values().stream().map(ShelfRow::itemId).distinct().toList());
		return ids.stream().filter(rows::containsKey).map(id -> {
			BookInfo info = infos.get(rows.get(id).itemId());
			Integer pages = (info instanceof BookInfo.Found(BookSummary book)) ? book.pages() : null;
			return new BookInfoItem(id, info, CalendarQueryService.heightLevel(pages));
		}).toList();
	}

	private Snapshot readSnapshot(Long memberId, UserBookStatus status) {
		List<ShelfRow> rows = userBookRepository.findShelf(memberId, status, Limit.of(MAX_ITEMS));
		if (rows.isEmpty()) {
			return new Snapshot(rows, Map.of());
		}
		Map<Long, CurrentCycle> cycles = readingCycleRepository
			.findCurrentCycles(rows.stream().map(ShelfRow::userBookId).toList())
			.stream()
			.collect(Collectors.toMap(CurrentCycle::userBookId, Function.identity()));
		return new Snapshot(rows, cycles);
	}

}
