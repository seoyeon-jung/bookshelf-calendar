package com.bookshelf.calendar.domain.reading;

import com.bookshelf.calendar.domain.book.BookSource;
import com.bookshelf.calendar.domain.book.info.BookInfo;
import com.bookshelf.calendar.domain.book.info.BookInfo.MissingReason;
import com.bookshelf.calendar.domain.book.info.BookInfoProperties;
import com.bookshelf.calendar.domain.book.info.BookInfoService;
import com.bookshelf.calendar.domain.reading.YearShelfQueryService.ShelfBook;
import com.bookshelf.calendar.external.booksearch.BookSummary;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * 월별 책장 캘린더 (#29, 기획서 4.5). DB 조회와 도서 정보(YES24) 조회를 나눈다.
 * <ul>
 * <li>짧은 읽기 전용 트랜잭션에서 쿼리 2번(전월 마지막 날~다음 달 첫날 기록, 그 달 완독)으로 읽는다. 이웃 달 이틀은 달을 넘는 이어 읽기 계산에만 쓴다</li>
 * <li>그 달에 완독했지만 그 달 하루 기록이 없는 책은 읽은 날짜를 모르므로 날짜에 꽂지 않고 따로(finishedBooks) 돌려준다 (#157)</li>
 * <li>트랜잭션이 끝난 뒤 그 달에 보이는 YES24 책만 모아 BookInfoService로 조회한다 (외부 호출을 기다리는 동안 DB 커넥션을 잡지 않는다)</li>
 * <li>조회가 실패한 책은 제목만 비우고 기록(쪽수·회독·이어 읽기)은 그대로 돌려준다</li>
 * <li>이어 읽기는 같은 서재 항목의 같은 회독이 전날·다음 날에도 있는지로 정한다 (기획서 4.2: 스트릭은 회독 안에서만)</li>
 * </ul>
 */
@Service
public class CalendarQueryService {

	/** 책등 색 토큰 수 (프론트 tokens.css의 --spine-1 ~ --spine-6) */
	static final int SPINE_COLOR_COUNT = 6;

	/** 쪽수를 모를 때의 분량 단계 (프론트 spineSize.ts의 기본 단계와 같다) */
	static final int DEFAULT_HEIGHT_LEVEL = 2;

	private final ReadingLogRepository readingLogRepository;
	private final ReadingCycleRepository readingCycleRepository;
	private final BookInfoService bookInfoService;
	private final int maxLookupItems;
	private final TransactionTemplate readOnlyTransaction;

	public CalendarQueryService(ReadingLogRepository readingLogRepository,
			ReadingCycleRepository readingCycleRepository, BookInfoService bookInfoService, BookInfoProperties bookInfoProperties,
			PlatformTransactionManager transactionManager) {
		this.readingLogRepository = readingLogRepository;
		this.readingCycleRepository = readingCycleRepository;
		this.bookInfoService = bookInfoService;
		this.maxLookupItems = bookInfoProperties.maxItems();
		this.readOnlyTransaction = new TransactionTemplate(transactionManager);
		this.readOnlyTransaction.setReadOnly(true);
	}

	/**
	 * 책등 하나 = 하루 기록 하나.
	 * @param title YES24 조회 결과 또는 CUSTOM 제목. 조회 실패면 null
	 * @param pagesRead 시작·끝 쪽이 둘 다 있을 때만
	 * @param itemId YES24 상품번호 (상품 상세 링크용). CUSTOM 책은 null
	 * @param missingReason YES24 책의 도서 정보가 없는 이유. 정보가 있거나 CUSTOM 책이면 null
	 * @param logId 기록 id (#73 고치기·지우기). startPage·endPage·memo는 사용자가 적은 그대로 (없으면 null)
	 * @param spineUrl 예스24 책등 이미지 주소 (#79). 이미 조회한 도서 정보에서 꺼내 응답에만 담는다. 조회 실패·CUSTOM이면 null
	 * @param coverUrl 예스24 표지 이미지 주소 (#117). spineUrl과 같은 방식으로 응답에만 담는다
	 */
	public record Spine(Long userBookId, int cycleNo, String title, String color, Integer pagesRead, int heightLevel,
			boolean continuesFromPrevDay, boolean continuesToNextDay, Long itemId, MissingReason missingReason,
			Long logId, Integer startPage, Integer endPage, String memo, String spineUrl, String coverUrl) {
	}

	public record Day(LocalDate date, List<Spine> spines) {
	}

	/**
	 * @param days 기록이 있는 날만, 날짜 오름차순. 같은 날 책등은 서재 항목·회독 순
	 * @param finishedBooks 그 달에 완독했지만(DAY·MONTH) 그 달 하루 기록이 없는 책 (#157). 연간 책장의 선반 순서
	 */
	public record MonthShelf(List<Day> days, List<ShelfBook> finishedBooks) {
	}

	/** 쿼리 결과 두 개 (트랜잭션 밖으로 넘긴다) */
	private record Rows(List<CalendarLogRow> logs, List<YearShelfRow> finished) {
	}

	/** 같은 서재 항목·같은 회독의 어느 날 기록 */
	private record StreakKey(Long userBookId, int cycleNo, LocalDate date) {
	}

	/** @param memberId 로그인 사용자 (세션에서) */
	public MonthShelf findMonth(Long memberId, YearMonth month) {
		LocalDate first = month.atDay(1);
		LocalDate last = month.atEndOfMonth();
		Rows found = readOnlyTransaction.execute(tx -> new Rows(
				readingLogRepository.findCalendarRows(memberId, first.minusDays(1), last.plusDays(1)),
				readingCycleRepository.findYearShelfRows(memberId, first, last)));
		List<CalendarLogRow> rows = found.logs();

		Set<StreakKey> logged = new HashSet<>();
		for (CalendarLogRow row : rows) {
			logged.add(new StreakKey(row.userBookId(), row.cycleNo(), row.readDate()));
		}
		List<CalendarLogRow> inMonth = rows.stream()
			.filter(row -> !row.readDate().isBefore(first) && !row.readDate().isAfter(last))
			.toList();

		List<YearShelfRow> finished = finishedWithoutLogs(found.finished(), inMonth);

		Map<Long, BookInfo> infos = lookUpBookInfos(inMonth, finished);

		Map<LocalDate, List<Spine>> days = new LinkedHashMap<>();
		for (CalendarLogRow row : inMonth) {
			boolean fromPrev = logged.contains(new StreakKey(row.userBookId(), row.cycleNo(), row.readDate().minusDays(1)));
			boolean toNext = logged.contains(new StreakKey(row.userBookId(), row.cycleNo(), row.readDate().plusDays(1)));
			days.computeIfAbsent(row.readDate(), date -> new ArrayList<>()).add(toSpine(row, infos, fromPrev, toNext));
		}
		return new MonthShelf(
				days.entrySet().stream().map(entry -> new Day(entry.getKey(), List.copyOf(entry.getValue()))).toList(),
				finished.stream()
					.map(row -> YearShelfQueryService.toShelfBook(row, infos, MissingReason.RATE_LIMITED))
					.toList());
	}

	/**
	 * 그 달 완독 가운데 하루 기록으로 이미 보이는 책을 뺀다. 책(서재 항목) 기준이라 다시 읽는 중인 회독의 기록만 있어도 뺀다.
	 * 달을 모르는 완독(YEAR)은 1월 1일로 저장돼 있어 1월 범위에 걸리지만 1월에 끝난 책이 아니므로 뺀다. 같은 달에 두 번 완독한 책은
	 * 마지막 회독만 남긴다
	 */
	private static List<YearShelfRow> finishedWithoutLogs(List<YearShelfRow> finished, List<CalendarLogRow> inMonth) {
		Set<Long> logged = new HashSet<>();
		inMonth.forEach(row -> logged.add(row.userBookId()));
		Map<Long, YearShelfRow> latest = new LinkedHashMap<>();
		for (YearShelfRow row : finished) {
			if (row.finishedPrecision() != FinishedPrecision.YEAR && !logged.contains(row.userBookId())) {
				latest.merge(row.userBookId(), row, (a, b) -> (a.cycleNo() > b.cycleNo()) ? a : b);
			}
		}
		return latest.values().stream().sorted(YearShelfQueryService.SHELF_ORDER).toList();
	}

	/**
	 * 그 달에 보이는 YES24 책을 처음 나온 순서(날짜·서재 항목 순, 그다음 이달에 완독한 책)로 모아 한 번에 조회한다. 이웃 달에만 있는 책은 부르지 않는다.
	 * 서로 다른 책이 한 번 조회 한도(max-items)를 넘으면 앞의 책만 조회한다: 호출 예산(초당 10건)을 지키고, 나머지는 정보 없음으로 둔다.
	 */
	private Map<Long, BookInfo> lookUpBookInfos(List<CalendarLogRow> inMonth, List<YearShelfRow> finished) {
		Set<Long> itemIds = new LinkedHashSet<>();
		for (CalendarLogRow row : inMonth) {
			if (row.source() == BookSource.YES24 && row.itemId() != null) {
				itemIds.add(row.itemId());
			}
		}
		for (YearShelfRow row : finished) {
			if (row.source() == BookSource.YES24 && row.itemId() != null) {
				itemIds.add(row.itemId());
			}
		}
		List<Long> toLookUp = itemIds.stream().limit(maxLookupItems).toList();
		return toLookUp.isEmpty() ? Map.of() : bookInfoService.findAll(toLookUp);
	}

	private static Spine toSpine(CalendarLogRow row, Map<Long, BookInfo> infos, boolean fromPrev, boolean toNext) {
		String title = null;
		Integer pages = null;
		String spineUrl = null;
		String coverUrl = null;
		Long itemId = null;
		MissingReason missingReason = null;
		if (row.source() == BookSource.CUSTOM) {
			title = row.customTitle();
			pages = row.customPageCount();
		}
		else {
			itemId = row.itemId();
			// 조회 한도를 넘어 부르지 않은 책: 한도 초과와 같게 "잠시 후 다시" (itemId 없는 YES24 책은 정상 데이터에서 오지 않는다)
			BookInfo info = (itemId == null) ? new BookInfo.Missing(MissingReason.UNAVAILABLE)
					: infos.getOrDefault(itemId, new BookInfo.Missing(MissingReason.RATE_LIMITED));
			switch (info) {
				case BookInfo.Found(BookSummary book) -> {
					title = book.title();
					pages = book.pages();
					spineUrl = book.spineUrl();
					coverUrl = book.coverUrl();
				}
				case BookInfo.Missing(MissingReason reason) -> missingReason = reason;
			}
		}
		return new Spine(row.userBookId(), row.cycleNo(), title, colorKey(row.bookId()),
				pagesRead(row.startPage(), row.endPage()), heightLevel(pages), fromPrev, toNext, itemId, missingReason,
				row.logId(), row.startPage(), row.endPage(), row.memo(), spineUrl, coverUrl);
	}

	/** 책 분량 단계 (책등 높이): ~200 / ~350 / ~500 / 501 이상 → 1~4. 쪽수를 모르면(null, 0 이하) 2 */
	public static int heightLevel(Integer pages) {
		if (pages == null || pages <= 0) {
			return DEFAULT_HEIGHT_LEVEL;
		}
		if (pages <= 200) {
			return 1;
		}
		if (pages <= 350) {
			return 2;
		}
		if (pages <= 500) {
			return 3;
		}
		return 4;
	}

	/** 책등 색 토큰 키. book id로 정해 같은 책은 날짜·사용자·회독과 관계없이 같은 색이다 (달력·연간 책장·서재 공용) */
	public static String colorKey(long bookId) {
		return "spine-" + (Math.floorMod(bookId, SPINE_COLOR_COUNT) + 1);
	}

	/** 그날 읽은 쪽수 (양끝 포함). 시작·끝 쪽이 둘 다 있을 때만 */
	static Integer pagesRead(Integer startPage, Integer endPage) {
		return (startPage == null || endPage == null) ? null : endPage - startPage + 1;
	}

}
