/**
 * 연간 책장 응답 (#41, #47, 기획서 4.8). GET /api/me/year-shelf?year=yyyy
 * 도서 정보(제목)는 서버가 표시할 때 예스24에서 조회한 값이다 (저장하지 않는다).
 */
import type { BookSearchAttribution } from "./books";
import type { HeightLevel } from "./calendar";
import { api } from "./client";
import type { BookInfoUnavailableReason } from "./myBooks";

/** 선반에 꽂힌 책 한 권 = 그 해에 끝난 회독 하나 */
export type ShelfBook = {
  userBookId: number;
  cycleNo: number;
  /** 도서 정보 조회에 실패하면 null (책등·완독 기록은 그대로 보여 준다) */
  title: string | null;
  /** 책등 색 토큰 키. 예: "spine-3" → var(--spine-3) */
  color: string;
  heightLevel: HeightLevel;
  /** yyyy-MM-dd. MONTH면 그 달 1일, YEAR면 그 해 1월 1일이라 실제 날짜가 아니다 */
  finishedAt: string;
  /** YEAR는 someday에만 나온다 */
  finishedPrecision: "DAY" | "MONTH" | "YEAR";
  bookInfoUnavailableReason: BookInfoUnavailableReason | null;
  /** 예스24 상품 상세 링크. CUSTOM 책은 null */
  detailUrl: string | null;
  /** 예스24 책등 이미지 주소 (#79, 화면 표시만). 조회 실패·CUSTOM은 null */
  spineUrl: string | null;
  /** 예스24 표지 이미지 주소 (#117, 화면 표시만). 조회 실패·CUSTOM은 null */
  coverUrl: string | null;
  /** 책 세로(mm). 책등 높이를 실제 비율로 그린다. 없으면 null */
  lengthMm: number | null;
  /** 책 두께(mm). 이미지를 불러오기 전·대체 책등의 폭에 쓴다. 없으면 null */
  thicknessMm: number | null;
};

/** 지금 읽는 책 한 권 (완독일 없음). 12월 선반 끝에 눕혀 표시한다 */
export type ReadingBook = Omit<ShelfBook, "finishedAt" | "finishedPrecision">;

export type YearShelfMonth = {
  /** 1~12 */
  month: number;
  /** 서버가 정한 선반 안 순서 (DAY 완독일 순 → MONTH). 그대로 꽂는다 */
  books: ShelfBook[];
};

export type YearShelfSummary = {
  /** 그 해에 끝난 회독 수 (someday 포함) */
  totalFinished: number;
  /** 완독이 가장 많은 달 모두 (오름차순). 달을 아는 완독이 없으면 빈 배열 */
  mostReadMonths: number[];
  mostReadCount: number;
  /** 그 해에 재독(2회독 이상)을 끝낸 서로 다른 책 수 */
  rereadBooks: number;
};

export type YearShelf = {
  year: number;
  /** 1~12월 12칸 */
  months: YearShelfMonth[];
  /** 달을 모르는 완독 (YEAR) */
  someday: ShelfBook[];
  reading: ReadingBook[];
  summary: YearShelfSummary;
  /** 화면 하단 출처 표기 (도서 정보 제공: 예스24) */
  attribution: BookSearchAttribution;
};

/** GET /api/me/year-shelf?year=yyyy (로그인 사용자 기준) */
export function getYearShelf(year: number, signal?: AbortSignal, deferInfo = false): Promise<YearShelf> {
  const params = new URLSearchParams({ year: String(year) });
  // #98: 캐시에 없는 도서 정보는 기다리지 않고 PENDING으로 바로 받는다
  if (deferInfo) params.set("deferInfo", "true");
  return api<YearShelf>(`/me/year-shelf?${params}`, { signal });
}
