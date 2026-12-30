package com.bookshelf.calendar.api.me;

import com.bookshelf.calendar.api.me.MyBookListResponse.Attribution;
import com.bookshelf.calendar.domain.book.info.BookInfo;
import com.bookshelf.calendar.domain.reading.CalendarQueryService;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.List;

/**
 * 월별 책장 캘린더 응답 (#29). 모양은 프론트 frontend/src/api/calendar.ts의 CalendarMonth와 같고,
 * 출처(attribution)와 책등별 상품 상세 링크·정보 없음 사유를 더했다. 도서 정보는 응답에만 담고 저장하지 않는다.
 * @param month yyyy-MM
 * @param days 기록이 있는 날만, 날짜 오름차순
 * @param finishedBooks 그 달에 완독했지만 그 달 하루 기록이 없는 책 (#157). 읽은 날짜를 몰라 days에 넣지 않는다. 필드는 연간 책장과 같다. 없으면 빈 배열
 * @param attribution 화면 하단 출처 표기 ("도서 정보 제공: 예스24"). 서재 목록 응답과 같은 값
 */
public record CalendarResponse(String month, List<Day> days, List<YearShelfResponse.ShelfBook> finishedBooks,
		Attribution attribution) {

	private static final String YES24_DETAIL_URL = "https://www.yes24.com/product/goods/";

	/** @param date yyyy-MM-dd */
	public record Day(LocalDate date, List<Spine> spines) {

		static Day from(CalendarQueryService.Day day) {
			return new Day(day.date(), day.spines().stream().map(Spine::from).toList());
		}

	}

	/**
	 * 그날 꽂힌 책등 하나 = 하루 기록 하나.
	 * @param title 도서 제목. 조회 실패면 null (사유는 bookInfoUnavailableReason)
	 * @param color 책등 색 토큰 키 ("spine-1" ~ "spine-6")
	 * @param pagesRead 그날 읽은 쪽수. 입력하지 않았으면 null
	 * @param heightLevel 책 분량 단계 1~4. 쪽수를 모르면 2
	 * @param continuesFromPrevDay 전날에도 같은 책·같은 회독을 읽었는지 (달이 바뀌어도 이어서 계산)
	 * @param continuesToNextDay 다음 날에도 같은 책·같은 회독을 읽었는지
	 * @param bookInfoUnavailableReason YES24 책인데 title이 null일 때 이유. 그 밖에는 null
	 * @param detailUrl 예스24 상품 상세 링크. DB의 itemId로 만들어 조회 실패와 관계없이 있다. CUSTOM 책은 null
	 * @param logId 기록 id. PATCH·DELETE /api/me/logs/{logId}로 고치거나 지운다 (#73)
	 * @param startPage 사용자가 적은 시작 쪽. 없으면 null
	 * @param endPage 사용자가 적은 끝 쪽. 없으면 null
	 * @param memo 사용자가 쓴 메모 (사용자 데이터, YES24 정보 아님). 없으면 null
	 * @param spineUrl 예스24 책등 이미지 주소 (#79, 화면 표시만, 저장 없음). 조회 실패·CUSTOM이면 null
	 * @param coverUrl 예스24 표지 이미지 주소 (#117, 화면 표시만, 저장 없음). 조회 실패·CUSTOM이면 null
	 */
	public record Spine(Long userBookId, int cycleNo, String title, String color, Integer pagesRead, int heightLevel,
			boolean continuesFromPrevDay, boolean continuesToNextDay,
			BookInfoUnavailableReason bookInfoUnavailableReason, String detailUrl, Long logId, Integer startPage,
			Integer endPage, String memo, String spineUrl, String coverUrl) {

		static Spine from(CalendarQueryService.Spine spine) {
			return new Spine(spine.userBookId(), spine.cycleNo(), spine.title(), spine.color(), spine.pagesRead(),
					spine.heightLevel(), spine.continuesFromPrevDay(), spine.continuesToNextDay(),
					BookInfoUnavailableReason.from(spine.missingReason()),
					(spine.itemId() == null) ? null : YES24_DETAIL_URL + spine.itemId(), spine.logId(),
					spine.startPage(), spine.endPage(), spine.memo(), spine.spineUrl(), spine.coverUrl());
		}

	}

	/**
	 * 도서 정보가 없는 이유. 서재 목록 응답과 같은 이름·값이다. 내부 구분(한도 초과·장애·대기 시간 초과)은 드러내지 않는다.
	 * NOT_FOUND: 상품이 없음 ("정보 없음"), TEMPORARY: 잠시 후 다시 조회하면 보일 수 있음, PENDING: 아직 불러오지 않음 (#98)
	 */
	public enum BookInfoUnavailableReason {

		NOT_FOUND,
		TEMPORARY,
		/** 아직 불러오지 않음 (#98, deferInfo=true 응답만). 화면이 GET /api/me/books/info로 채운다 */
		PENDING;

		static BookInfoUnavailableReason from(BookInfo.MissingReason reason) {
			if (reason == null) {
				return null;
			}
			return switch (reason) {
				case NOT_FOUND -> NOT_FOUND;
				case RATE_LIMITED, UNAVAILABLE, TIMEOUT -> TEMPORARY;
				case PENDING -> PENDING;
			};
		}

	}

	static CalendarResponse from(YearMonth month, CalendarQueryService.MonthShelf shelf) {
		return new CalendarResponse(month.toString(), shelf.days().stream().map(Day::from).toList(),
				shelf.finishedBooks().stream().map(YearShelfResponse.ShelfBook::from).toList(),
				MyBookListResponse.YES24_ATTRIBUTION);
	}

}
