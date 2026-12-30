/**
 * 월별 캘린더 응답 (기획서 6장 캘린더 응답 예시).
 * GET /api/me/calendar?month=yyyy-MM 응답. 도서 정보(제목)는 서버가 표시할 때 예스24에서 조회한 값이다.
 */
import type { BookSearchAttribution } from "./books";
import type { BookInfoUnavailableReason } from "./myBooks";
import type { ShelfBook } from "./yearShelf";

/** 책 분량 단계. 1이 가장 얇은 책, 4가 가장 두꺼운 책 (책등 높이) */
export type HeightLevel = 1 | 2 | 3 | 4;

/** 그날 꽂힌 책등 하나 = 하루 기록 하나 */
export type CalendarSpine = {
  userBookId: number;
  cycleNo: number;
  /** 도서 정보 조회에 실패하면 null (기록·책등은 그대로 보여 준다) */
  title: string | null;
  /** 책등 색 토큰 키. 예: "spine-3" → var(--spine-3) */
  color: string;
  /** 그날 읽은 쪽수. 입력하지 않았으면 null */
  pagesRead: number | null;
  heightLevel: HeightLevel;
  /** 전날에도 같은 책을 읽었는지 (달이 바뀌어도 이어서 계산) */
  continuesFromPrevDay: boolean;
  /** 다음 날에도 같은 책을 읽었는지 */
  continuesToNextDay: boolean;
  /** title이 null인 이유. 정상이면 null */
  bookInfoUnavailableReason: BookInfoUnavailableReason | null;
  /** 예스24 상품 상세 링크. CUSTOM 책은 null */
  detailUrl: string | null;
  /** 기록 id. PATCH·DELETE /api/me/logs/{logId}로 고치거나 지운다 (#73) */
  logId: number;
  /** 사용자가 적은 시작 쪽·끝 쪽·메모. 없으면 null */
  startPage: number | null;
  endPage: number | null;
  memo: string | null;
  /** 예스24 책등 이미지 주소 (#79, 화면 표시만). 조회 실패·CUSTOM은 null */
  spineUrl: string | null;
  /** 예스24 표지 이미지 주소 (#117, 화면 표시만). 조회 실패·CUSTOM은 null */
  coverUrl: string | null;
};

export type CalendarDay = {
  /** yyyy-MM-dd */
  date: string;
  spines: CalendarSpine[];
};

export type CalendarMonth = {
  /** yyyy-MM */
  month: string;
  /** 기록이 있는 날만 들어 있다 */
  days: CalendarDay[];
  /** 그 달에 완독했지만 그 달 하루 기록이 없는 책 (#157). 하루 기록이 아니므로 days와 따로 오고, 화면이 날짜 칸에 흩어 꽂는다 (shelf/scatter.ts). 없으면 빈 배열 */
  finishedBooks: ShelfBook[];
  /** 출처 표기 (도서 정보 제공: 예스24) */
  attribution: BookSearchAttribution;
};
