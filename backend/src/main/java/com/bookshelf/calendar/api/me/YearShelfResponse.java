package com.bookshelf.calendar.api.me;

import com.bookshelf.calendar.api.me.CalendarResponse.BookInfoUnavailableReason;
import com.bookshelf.calendar.api.me.MyBookListResponse.Attribution;
import com.bookshelf.calendar.domain.reading.FinishedPrecision;
import com.bookshelf.calendar.domain.reading.YearShelfQueryService;
import java.time.LocalDate;
import java.util.List;

/**
 * 연간 책장 응답 (#41, 기획서 4.8). 도서 정보는 응답에만 담고 저장하지 않는다.
 * @param year yyyy
 * @param months 1~12월 12칸. 완독이 없는 달은 books가 빈 배열
 * @param someday 그 해 언젠가 끝난 회독 (달을 모르는 완독, finishedPrecision = YEAR, #47). userBookId·cycleNo 순.
 * 없으면 빈 배열
 * @param reading 지금 읽는 책 (READING, 현재 회독). userBookId 오름차순. 12월 선반 끝에 눕혀 표시하는 용도
 * @param attribution 화면 하단 출처 표기 ("도서 정보 제공: 예스24"). 서재 목록 응답과 같은 값
 */
public record YearShelfResponse(int year, List<Month> months, List<ShelfBook> someday, List<ReadingBook> reading,
		Summary summary, Attribution attribution) {

	private static final String YES24_DETAIL_URL = "https://www.yes24.com/product/goods/";

	/** @param books 선반 안 순서: DAY 완독일 순 → MONTH, 같으면 userBookId·cycleNo 순 */
	public record Month(int month, List<ShelfBook> books) {

		static Month from(YearShelfQueryService.Month month) {
			return new Month(month.month(), month.books().stream().map(ShelfBook::from).toList());
		}

	}

	/**
	 * 선반에 꽂힌 책 한 권 = 그 해에 끝난 회독 하나.
	 * @param title 도서 제목. 조회 실패면 null (사유는 bookInfoUnavailableReason)
	 * @param color 책등 색 토큰 키 ("spine-1" ~ "spine-6"). 캘린더와 같은 규칙
	 * @param heightLevel 책 분량 단계 1~4. 쪽수를 모르면 2
	 * @param finishedAt 완독일 yyyy-MM-dd. finishedPrecision이 MONTH면 그 달 1일, YEAR면 그 해 1월 1일 (실제 날짜가 아님)
	 * @param finishedPrecision DAY | MONTH | YEAR (YEAR는 someday에만 나온다)
	 * @param bookInfoUnavailableReason YES24 책인데 title이 null일 때 이유. 그 밖에는 null
	 * @param detailUrl 예스24 상품 상세 링크. CUSTOM 책은 null
	 * @param spineUrl 예스24 책등 이미지 주소 (#79, 화면 표시만, 저장 없음). 조회 실패·CUSTOM이면 null
	 * @param lengthMm 책 세로(mm). 책등 높이를 실제 비율로 그린다. 없으면 null
	 * @param thicknessMm 책 두께(mm). 이미지를 불러오기 전 책등 폭에 쓴다. 없으면 null
	 * @param coverUrl 예스24 표지 이미지 주소 (#117, 화면 표시만, 저장 없음). 조회 실패·CUSTOM이면 null
	 */
	public record ShelfBook(Long userBookId, int cycleNo, String title, String color, int heightLevel,
			LocalDate finishedAt, FinishedPrecision finishedPrecision,
			BookInfoUnavailableReason bookInfoUnavailableReason, String detailUrl, String spineUrl, Integer lengthMm,
			Integer thicknessMm, String coverUrl) {

		static ShelfBook from(YearShelfQueryService.ShelfBook book) {
			return new ShelfBook(book.userBookId(), book.cycleNo(), book.title(), book.color(), book.heightLevel(),
					book.finishedAt(), book.finishedPrecision(),
					BookInfoUnavailableReason.from(book.missingReason()), toDetailUrl(book.itemId()), book.spineUrl(),
					book.lengthMm(), book.thicknessMm(), book.coverUrl());
		}

	}

	/** 지금 읽는 책 한 권. 필드 뜻은 ShelfBook과 같다 (완독일 없음) */
	public record ReadingBook(Long userBookId, int cycleNo, String title, String color, int heightLevel,
			BookInfoUnavailableReason bookInfoUnavailableReason, String detailUrl, String spineUrl, Integer lengthMm,
			Integer thicknessMm, String coverUrl) {

		static ReadingBook from(YearShelfQueryService.ShelfBook book) {
			return new ReadingBook(book.userBookId(), book.cycleNo(), book.title(), book.color(), book.heightLevel(),
					BookInfoUnavailableReason.from(book.missingReason()), toDetailUrl(book.itemId()), book.spineUrl(),
					book.lengthMm(), book.thicknessMm(), book.coverUrl());
		}

	}

	/**
	 * @param totalFinished 그 해에 끝난 회독 수 (재독하면 두 번 센다). someday 포함
	 * @param mostReadMonths 완독이 가장 많은 달 모두 (오름차순). someday는 세지 않는다. 달을 아는 완독이 없으면 빈 배열
	 * @param mostReadCount 그 달의 완독 수. 달을 아는 완독이 없으면 0
	 * @param rereadBooks 그 해에 2회독 이상인 회독을 끝낸 서로 다른 책 수
	 */
	public record Summary(int totalFinished, List<Integer> mostReadMonths, int mostReadCount, int rereadBooks) {

		static Summary from(YearShelfQueryService.Summary summary) {
			return new Summary(summary.totalFinished(), summary.mostReadMonths(), summary.mostReadCount(),
					summary.rereadBooks());
		}

	}

	private static String toDetailUrl(Long itemId) {
		return (itemId == null) ? null : YES24_DETAIL_URL + itemId;
	}

	static YearShelfResponse from(YearShelfQueryService.YearShelf shelf) {
		return new YearShelfResponse(shelf.year(), shelf.months().stream().map(Month::from).toList(),
				shelf.someday().stream().map(ShelfBook::from).toList(), shelf.reading().stream().map(ReadingBook::from).toList(), Summary.from(shelf.summary()),
				MyBookListResponse.YES24_ATTRIBUTION);
	}

}
