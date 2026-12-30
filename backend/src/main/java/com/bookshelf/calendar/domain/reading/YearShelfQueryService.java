package com.bookshelf.calendar.domain.reading;

import com.bookshelf.calendar.domain.book.BookSource;
import com.bookshelf.calendar.domain.book.info.BookInfo;
import com.bookshelf.calendar.domain.book.info.BookInfo.MissingReason;
import com.bookshelf.calendar.domain.book.info.BookInfoProperties;
import com.bookshelf.calendar.domain.book.info.BookInfoService;
import com.bookshelf.calendar.domain.userbook.UserBookStatus;
import com.bookshelf.calendar.external.booksearch.BookSummary;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.IntStream;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * 연간 책장 (#41, 기획서 4.8). 12개 선반에 그 달에 끝난 회독을 꽂고, 지금 읽는 책은 따로 돌려준다.
 * 달을 모르는 완독(YEAR, #47)은 1월 1일로 저장돼 있지만 1월 선반이 아니라 "언젠가"(someday) 목록에 둔다.
 * 캘린더(#29)와 같은 구조로 DB 조회와 도서 정보(YES24) 조회를 나눈다.
 * <ul>
 * <li>짧은 읽기 전용 트랜잭션에서 쿼리 2번(그 해 완독 범위, 지금 읽는 책)으로 읽는다. 책 수와 관계없이 SQL 수는 같다</li>
 * <li>트랜잭션이 끝난 뒤 YES24 책을 1월 → 12월 → 언젠가 → 지금 읽는 책 순으로 모아 BookInfoService로 한 번 조회한다</li>
 * <li>조회가 실패한 책은 제목만 비우고 나머지(회독·완독일·색·링크)는 그대로 돌려준다</li>
 * <li>색·분량 단계는 캘린더와 같은 규칙(CalendarQueryService.colorKey, heightLevel)을 쓴다</li>
 * </ul>
 */
@Service
public class YearShelfQueryService {

	/**
	 * 선반 안 순서: 날짜를 아는 완독(DAY)을 완독일 순으로 먼저, 달만 아는 완독(MONTH, 1일로 저장)은 끝에.
	 * MONTH를 1일 그대로 정렬하면 "그 달 어느 날"인 책이 1일에 읽은 것처럼 맨 앞에 서기 때문이다. 같으면 서재 항목, 회독 순
	 */
	static final Comparator<YearShelfRow> SHELF_ORDER = Comparator
		.comparing((YearShelfRow row) -> row.finishedPrecision() == FinishedPrecision.MONTH)
		.thenComparing(YearShelfRow::finishedAt)
		.thenComparing(YearShelfRow::userBookId)
		.thenComparingInt(YearShelfRow::cycleNo);

	/** 언젠가(YEAR) 안 순서: 날짜 정보가 없으므로 서재 항목, 회독 순 */
	static final Comparator<YearShelfRow> SOMEDAY_ORDER = Comparator.comparing(YearShelfRow::userBookId)
		.thenComparingInt(YearShelfRow::cycleNo);

	private final ReadingCycleRepository readingCycleRepository;
	private final BookInfoService bookInfoService;
	private final int maxLookupItems;
	private final TransactionTemplate readOnlyTransaction;

	public YearShelfQueryService(ReadingCycleRepository readingCycleRepository, BookInfoService bookInfoService,
			BookInfoProperties bookInfoProperties, PlatformTransactionManager transactionManager) {
		this.readingCycleRepository = readingCycleRepository;
		this.bookInfoService = bookInfoService;
		this.maxLookupItems = bookInfoProperties.maxItems();
		this.readOnlyTransaction = new TransactionTemplate(transactionManager);
		this.readOnlyTransaction.setReadOnly(true);
	}

	/**
	 * 책 한 권 = 회독 하나.
	 * @param title YES24 조회 결과 또는 CUSTOM 제목. 조회 실패면 null
	 * @param finishedAt 완독일 (MONTH면 그 달 1일, YEAR면 그 해 1월 1일). 지금 읽는 책이면 null
	 * @param finishedPrecision 지금 읽는 책이면 null
	 * @param itemId YES24 상품번호 (상품 상세 링크용). CUSTOM 책은 null
	 * @param missingReason YES24 책의 도서 정보가 없는 이유. 정보가 있거나 CUSTOM 책이면 null
	 * @param spineUrl 예스24 책등 이미지 주소 (#79). 이미 조회한 도서 정보에서 꺼내 응답에만 담는다. 조회 실패·CUSTOM이면 null
	 * @param lengthMm 책 세로(mm, 예스24 판형 length). 책등 높이를 실제 비율로 그리는 데 쓴다. 없으면 null
	 * @param thicknessMm 책 두께(mm, 예스24 판형 height). 없으면 null
	 * @param coverUrl 예스24 표지 이미지 주소 (#117). spineUrl과 같은 방식으로 응답에만 담는다
	 */
	public record ShelfBook(Long userBookId, int cycleNo, String title, String color, int heightLevel,
			LocalDate finishedAt, FinishedPrecision finishedPrecision, Long itemId, MissingReason missingReason,
			String spineUrl, Integer lengthMm, Integer thicknessMm, String coverUrl) {
	}

	/** @param month 1~12 */
	public record Month(int month, List<ShelfBook> books) {
	}

	/**
	 * @param totalFinished 그 해에 끝난 회독 수 (재독하면 두 번 센다)
	 * @param mostReadMonths 완독이 가장 많은 달 모두, 오름차순. 달을 아는 완독(DAY·MONTH)만 센다. 없으면 빈 목록
	 * @param mostReadCount 그 달의 완독 수. 달을 아는 완독이 없으면 0
	 * @param rereadBooks 그 해에 2회독 이상인 회독을 끝낸 서로 다른 책 수
	 */
	public record Summary(int totalFinished, List<Integer> mostReadMonths, int mostReadCount, int rereadBooks) {
	}

	/**
	 * @param months 1~12월 12칸 (완독이 없는 달은 빈 목록)
	 * @param someday 그 해 언젠가 끝난 회독 (YEAR). 없으면 빈 목록
	 */
	public record YearShelf(int year, List<Month> months, List<ShelfBook> someday, List<ShelfBook> reading,
			Summary summary) {
	}

	/** 쿼리 결과 두 개 (트랜잭션 밖으로 넘긴다) */
	private record Rows(List<YearShelfRow> finished, List<YearShelfRow> reading) {
	}

	/**
	 * @param memberId 로그인 사용자 (세션에서)
	 * @param year 2000~2099 (컨트롤러에서 검증)
	 */
	public YearShelf findYear(Long memberId, int year) {
		return findYear(memberId, year, false);
	}

	/**
	 * @param deferInfo true면 캐시에 있는 도서 정보만 담고 나머지는 PENDING으로 바로 돌려준다 (#98 점진 로딩).
	 * 화면은 PENDING 책을 GET /api/me/books/info로 나눠 채운다
	 */
	public YearShelf findYear(Long memberId, int year, boolean deferInfo) {
		LocalDate from = LocalDate.of(year, 1, 1);
		LocalDate to = LocalDate.of(year, 12, 31);
		Rows rows = readOnlyTransaction.execute(tx -> new Rows(
				readingCycleRepository.findYearShelfRows(memberId, from, to),
				readingCycleRepository.findCurrentCycleRows(memberId, UserBookStatus.READING)));

		List<List<YearShelfRow>> byMonth = IntStream.range(0, 12)
			.mapToObj(i -> (List<YearShelfRow>) new ArrayList<YearShelfRow>())
			.toList();
		List<YearShelfRow> somedayRows = new ArrayList<>();
		for (YearShelfRow row : rows.finished()) {
			if (row.finishedPrecision() == FinishedPrecision.YEAR) {
				somedayRows.add(row);
			}
			else {
				byMonth.get(row.finishedAt().getMonthValue() - 1).add(row);
			}
		}
		byMonth.forEach(shelf -> shelf.sort(SHELF_ORDER));
		somedayRows.sort(SOMEDAY_ORDER);

		List<YearShelfRow> lookupOrder = new ArrayList<>();
		byMonth.forEach(lookupOrder::addAll);
		lookupOrder.addAll(somedayRows);
		lookupOrder.addAll(rows.reading());
		Map<Long, BookInfo> infos = lookUpBookInfos(lookupOrder, deferInfo);
		// 조회 한도(max-items)를 넘어 부르지 않은 책: 기다리는 조회면 "잠시 후 다시", deferInfo면 화면이 채우도록 PENDING (#98)
		MissingReason notLookedUp = deferInfo ? MissingReason.PENDING : MissingReason.RATE_LIMITED;

		List<Month> months = IntStream.range(0, 12)
			.mapToObj(i -> new Month(i + 1,
					byMonth.get(i).stream().map(row -> toShelfBook(row, infos, notLookedUp)).toList()))
			.toList();
		List<ShelfBook> someday = somedayRows.stream().map(row -> toShelfBook(row, infos, notLookedUp)).toList();
		List<ShelfBook> reading = rows.reading().stream().map(row -> toShelfBook(row, infos, notLookedUp)).toList();
		return new YearShelf(year, months, someday, reading, summarize(rows.finished()));
	}

	/**
	 * 그 해에 끝난 회독으로 요약을 만든다. 장르 요약은 별도 이슈.
	 * YEAR(달 모름)는 총 완독·재독에는 세고, 달별 카운트에서는 뺀다 (1월 1일로 저장돼 있어도 1월이 아니다).
	 */
	static Summary summarize(List<YearShelfRow> finished) {
		int[] counts = new int[12];
		Set<Long> reread = new HashSet<>();
		for (YearShelfRow row : finished) {
			if (row.finishedPrecision() != FinishedPrecision.YEAR) {
				counts[row.finishedAt().getMonthValue() - 1]++;
			}
			if (row.cycleNo() >= 2) {
				reread.add(row.userBookId());
			}
		}
		int max = IntStream.of(counts).max().orElse(0);
		List<Integer> mostReadMonths = (max == 0) ? List.of()
				: IntStream.range(0, 12).filter(i -> counts[i] == max).mapToObj(i -> i + 1).toList();
		return new Summary(finished.size(), mostReadMonths, max, reread.size());
	}

	/**
	 * YES24 책을 보이는 순서(1월 → 12월 → 언젠가 → 지금 읽는 책)로 모아 한 번에 조회한다.
	 * 서로 다른 책이 한 번 조회 한도(max-items)를 넘으면 앞의 책만 조회한다: 호출 예산(초당 10건)을 지키고, 나머지는 정보 없음으로 둔다
	 * (캘린더와 같은 규칙).
	 */
	private Map<Long, BookInfo> lookUpBookInfos(List<YearShelfRow> rows, boolean deferInfo) {
		Set<Long> itemIds = new LinkedHashSet<>();
		for (YearShelfRow row : rows) {
			if (row.source() == BookSource.YES24 && row.itemId() != null) {
				itemIds.add(row.itemId());
			}
		}
		List<Long> toLookUp = itemIds.stream().limit(maxLookupItems).toList();
		if (toLookUp.isEmpty()) {
			return Map.of();
		}
		return deferInfo ? bookInfoService.findCached(toLookUp) : bookInfoService.findAll(toLookUp);
	}

	/** 월간 책장의 '이달에 완독한 책'(#157, CalendarQueryService)도 같은 모양을 쓴다 */
	static ShelfBook toShelfBook(YearShelfRow row, Map<Long, BookInfo> infos, MissingReason notLookedUp) {
		String title = null;
		Integer pages = null;
		String spineUrl = null;
		String coverUrl = null;
		Integer lengthMm = null;
		Integer thicknessMm = null;
		Long itemId = null;
		MissingReason missingReason = null;
		if (row.source() == BookSource.CUSTOM) {
			title = row.customTitle();
			pages = row.customPageCount();
		}
		else {
			itemId = row.itemId();
			// 조회 한도를 넘어 부르지 않은 책은 notLookedUp (itemId 없는 YES24 책은 정상 데이터에서 오지 않는다)
			BookInfo info = (itemId == null) ? new BookInfo.Missing(MissingReason.UNAVAILABLE)
					: infos.getOrDefault(itemId, new BookInfo.Missing(notLookedUp));
			switch (info) {
				case BookInfo.Found(BookSummary book) -> {
					title = book.title();
					pages = book.pages();
					spineUrl = book.spineUrl();
					coverUrl = book.coverUrl();
					lengthMm = book.length();
					thicknessMm = book.height();
				}
				case BookInfo.Missing(MissingReason reason) -> missingReason = reason;
			}
		}
		return new ShelfBook(row.userBookId(), row.cycleNo(), title, CalendarQueryService.colorKey(row.bookId()),
				CalendarQueryService.heightLevel(pages), row.finishedAt(), row.finishedPrecision(), itemId,
				missingReason, spineUrl,
				lengthMm, thicknessMm, coverUrl);
	}

}
