import { api } from "./client";
import type { BookSearchAttribution } from "./books";
import type { HeightLevel } from "./calendar";
import type { FinishedValue } from "../shelf/finishedEdit";

/** 서재 상태 (기획서 4.2) */
export type UserBookStatus = "READING" | "PAUSED" | "DONE" | "WISH";

/** 현재 회독 요약. 날짜는 yyyy-MM-dd */
export type MyBookCycle = {
  cycleNo: number;
  startedAt: string | null;
  finishedAt: string | null;
  /** MONTH면 finishedAt은 그 달 1일, YEAR(달 모름)면 그 해 1월 1일이다. 실제 날짜가 아니므로 날짜로 표시하지 않는다 */
  finishedPrecision: "DAY" | "MONTH" | "YEAR" | null;
};

/** 화면 표시용 도서 정보. 예스24에서 조회한 값이라 저장하지 않고 표시만 한다 */
export type MyBookInfo = {
  title: string | null;
  subTitle: string | null;
  author: string | null;
  publisher: string | null;
  coverUrl: string | null;
  spineUrl: string | null;
  pages: number | null;
  width: number | null;
  length: number | null;
  height: number | null;
};

/**
 * NOT_FOUND: 상품 없음, TEMPORARY: 잠시 후 다시 조회하면 보일 수 있음,
 * PENDING: 아직 불러오지 않음 (#98, deferInfo=true 응답만. 화면이 getBookInfos로 채운다)
 */
export type BookInfoUnavailableReason = "NOT_FOUND" | "TEMPORARY" | "PENDING";

export type MyBookItem = {
  userBookId: number;
  status: UserBookStatus;
  addedAt: string;
  source: "YES24" | "CUSTOM";
  /** CUSTOM 책은 null */
  itemId: number | null;
  /** 예스24 상품 상세 링크. 도서 정보 조회가 실패해도 있다. CUSTOM 책은 null */
  detailUrl: string | null;
  /** WISH는 null */
  currentCycle: MyBookCycle | null;
  /** 조회 실패·CUSTOM 책이면 null */
  bookInfo: MyBookInfo | null;
  /** YES24 책인데 bookInfo가 null일 때만 값이 있다 */
  bookInfoUnavailableReason: BookInfoUnavailableReason | null;
  /** 책등 색 키 ("spine-1" ~ "spine-6"). 달력과 같은 규칙(book id 기준)이라 같은 책은 같은 색 (#77) */
  color: string;
};

export type MyBookListResponse = {
  items: MyBookItem[];
  /** 목록 하단 출처 표기 (검색 응답과 같은 형태) */
  attribution: BookSearchAttribution;
};

/** GET /api/me/books. status를 생략하면 전체 (로그인 사용자 기준, 최근 담은 순) */
export function getMyBooks(
  status?: UserBookStatus,
  signal?: AbortSignal,
  deferInfo = false,
): Promise<MyBookListResponse> {
  const params = new URLSearchParams();
  if (status) params.set("status", status);
  // #98: 캐시에 없는 도서 정보는 기다리지 않고 PENDING으로 바로 받는다
  if (deferInfo) params.set("deferInfo", "true");
  const query = params.size > 0 ? `?${params}` : "";
  return api<MyBookListResponse>(`/me/books${query}`, { signal });
}

/** 도서 정보 API의 책 1권 (#98). heightLevel은 쪽수로 정한 분량 단계 (연간 책장 책등 높이) */
export type MyBookInfoItem = {
  userBookId: number;
  bookInfo: MyBookInfo | null;
  bookInfoUnavailableReason: BookInfoUnavailableReason | null;
  heightLevel: HeightLevel;
};

/**
 * GET /api/me/books/info?ids=: 내 서재 항목 1~10권의 도서 정보 (#98 점진 로딩).
 * 남의 id·없는 id·직접 등록한 책은 결과에서 빠진다
 */
export function getBookInfos(userBookIds: number[], signal?: AbortSignal): Promise<{ items: MyBookInfoItem[] }> {
  return api<{ items: MyBookInfoItem[] }>(`/me/books/info?${new URLSearchParams({ ids: userBookIds.join(",") })}`, {
    signal,
  });
}

/**
 * 빠른 등록 요청. finishedMonth("yyyy-MM"), finishedDate("yyyy-MM-dd"), finishedYear(예: 2026, 달을 모를 때) 중
 * 정확히 하나만 보낸다
 */
export type QuickDoneRequest =
  | { itemId: number; finishedMonth: string; finishedDate?: never; finishedYear?: never }
  | { itemId: number; finishedDate: string; finishedMonth?: never; finishedYear?: never }
  | { itemId: number; finishedYear: number; finishedMonth?: never; finishedDate?: never };

/** 빠른 등록 응답. 도서 정보는 없다 */
export type QuickDoneResponse = {
  userBookId: number;
  bookId: number;
  itemId: number;
  status: UserBookStatus;
  currentCycle: MyBookCycle;
  /** 위시리스트에 있던 책을 완독으로 옮겼으면 true */
  fromWish: boolean;
};

/** POST /api/me/books/quick-done: 올해 읽은 책 빠른 등록 (완독 + 회독 1, 로그인 사용자 기준) */
export function quickDone(body: QuickDoneRequest): Promise<QuickDoneResponse> {
  return api<QuickDoneResponse>("/me/books/quick-done", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

/** 서재 담기 요청. 이 화면들에서는 WISH·READING만 보낸다 (DONE은 빠른 등록으로) */
export type AddBookRequest = { itemId: number; status: "WISH" | "READING" };

/** 서재 담기 응답. 도서 정보는 없다 */
export type AddBookResponse = {
  userBookId: number;
  bookId: number;
  itemId: number;
  status: UserBookStatus;
};

/** POST /api/me/books: 서재에 담기 (로그인 사용자 기준). 이미 담은 책은 409 ALREADY_IN_SHELF */
export function addBook(body: AddBookRequest): Promise<AddBookResponse> {
  return api<AddBookResponse>("/me/books", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

/** 상태 변경·다시 읽기 응답. 도서 정보는 없다 */
export type ChangeStatusResponse = {
  userBookId: number;
  status: UserBookStatus;
  currentCycle: MyBookCycle | null;
};

/** PATCH /api/me/books/{userBookId}: 상태 변경 (WISH → READING 등). 남의 id·없는 id는 404 */
export function changeBookStatus(userBookId: number, status: UserBookStatus): Promise<ChangeStatusResponse> {
  return api<ChangeStatusResponse>(`/me/books/${userBookId}`, {
    method: "PATCH",
    body: JSON.stringify({ status }),
  });
}

/** POST /api/me/books/{userBookId}/reread: 다 읽은 책 다시 읽기 (새 회독, READING) */
export function rereadBook(userBookId: number): Promise<ChangeStatusResponse> {
  return api<ChangeStatusResponse>(`/me/books/${userBookId}/reread`, { method: "POST" });
}

/** 서재에서 빼면 함께 지워지는 하루 기록 수와 회독 수 */
export type DeletePreview = { logCount: number; cycleCount: number };

/** GET /api/me/books/{userBookId}/delete-preview (#128). 남의 id·없는 id는 404 */
export function getDeletePreview(userBookId: number, signal?: AbortSignal): Promise<DeletePreview> {
  return api<DeletePreview>(`/me/books/${userBookId}/delete-preview`, { signal });
}

/** DELETE /api/me/books/{userBookId}: 서재에서 빼기 (#128). 회독과 하루 기록도 함께 지워진다 */
export function deleteBook(userBookId: number): Promise<void> {
  return api<void>(`/me/books/${userBookId}`, { method: "DELETE" });
}

/** PATCH /api/me/books/{userBookId}/finished: 완독한 날 고치기 (#159). 완독 시점은 날짜·달·해 중 하나만 보낸다 */
export function changeFinished(
  userBookId: number,
  body: { cycleNo: number } & FinishedValue,
): Promise<{ userBookId: number; cycle: MyBookCycle }> {
  return api(`/me/books/${userBookId}/finished`, {
    method: "PATCH",
    body: JSON.stringify(body),
  });
}
