/**
 * 하루 기록(오늘 읽은 책 꽂기) 입력 계산. 날짜는 "yyyy-MM-dd", 오늘은 todayKst()로 받는다.
 * 검증 기준은 서버 CreateLogRequest와 같다: 쪽수는 선택·1 이상 정수, 둘 다 있으면 시작 ≤ 끝, 메모 1000자(UTF-16) 이하.
 * (Node 확인 스크립트에서도 import하므로 다른 파일을 import하지 않는다)
 */

/** 서버 LogContentRules.MEMO_MAX와 같은 값. JS string.length도 Java처럼 UTF-16 단위로 센다 */
export const MEMO_MAX = 1000;

/** Java Integer 최댓값. 넘으면 서버가 INVALID_REQUEST로 거절하므로 미리 막는다 */
const INT_MAX = 2147483647;

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** 형식이 맞고 달력에 실제로 있는 날짜인지 (2026-02-30은 false) */
function isRealDate(value: string): boolean {
  const m = DATE_RE.exec(value);
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const dt = new Date(Date.UTC(y, mo - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d;
}

/**
 * URL의 ?date= 값을 기록 날짜로 쓸 수 있으면 그대로, 아니면 null.
 * 실제 있는 날짜이고 오늘(KST) 이하일 때만 쓴다 (URL은 사용자가 고칠 수 있는 값이라 그대로 믿지 않는다).
 */
export function parseReadDateParam(raw: string | null, today: string): string | null {
  if (!raw || !isRealDate(raw)) return null;
  return raw <= today ? raw : null;
}

/**
 * 기록 화면 주소 (#105, #109: 팝업의 "다른 책 찾기"). 책장(/)에서 지난 날을 골라 두었으면 그 날로 기록을 시작한다.
 * 고른 날은 책장이 주소의 ?date=에 남긴다. 오늘·미래·잘못된 값, 다른 화면이면 기본값(오늘)
 */
export function addLogPath(pathname: string, date: string | null, today: string): string {
  const picked = pathname === "/" ? parseReadDateParam(date, today) : null;
  return picked !== null && picked < today ? `/add?date=${picked}` : "/add";
}

/** 쪽수 입력 한 칸. 빈 칸이면 null(입력 안 함), 1 이상 정수면 그 값, 아니면 undefined(오류) */
export function parsePageInput(text: string): number | null | undefined {
  const trimmed = text.trim();
  if (trimmed === "") return null;
  if (!/^\d+$/.test(trimmed)) return undefined;
  const n = Number(trimmed);
  return n >= 1 && n <= INT_MAX ? n : undefined;
}

/**
 * 기록하면서 완독 체크 글자 (#94). 지난 날짜에도 기록하므로 고른 날이 오늘이 아니면 "이날"
 * (완독일은 오늘이 아니라 고른 날로 저장된다)
 */
export function finishLabel(date: string, today: string): string {
  return date === today ? "오늘 다 읽었습니다 (완독)" : "이날 다 읽었습니다 (완독)";
}

/** 기록 화면 제목 (#109). 지난 날짜에 "오늘"이라고 하지 않는다 */
export function logHeading(date: string, today: string): string {
  return date === today ? "오늘 읽은 책 꽂기" : "이날 읽은 책 꽂기";
}

/** 그날 꽂힌 기록에서 겹침을 보는 데 쓰는 필드 (달력 응답 책등과 구조가 같다) */
export type LoggedSpine = { userBookId: number; cycleNo: number };

/**
 * 그날 이미 꽂은 책인지 (#109). 서버 규칙(회독·날짜마다 기록 하나)과 같이 회독까지 비교한다:
 * 그날 완독하고 다시 읽기 시작한 책은 새 회독이라 또 꽂을 수 있다
 */
export function isLoggedOn(spines: readonly LoggedSpine[], userBookId: number, cycleNo: number | undefined): boolean {
  return spines.some((s) => s.userBookId === userBookId && s.cycleNo === cycleNo);
}

/** 화면 입력값 (input은 문자열) */
export type LogDraft = { startPage: string; endPage: string; memo: string };

/** 서버로 보낼 쪽수·메모. 입력하지 않은 값은 null */
export type LogContent = { startPage: number | null; endPage: number | null; memo: string | null };

export type LogDraftError = "START_PAGE" | "END_PAGE" | "PAGE_RANGE" | "MEMO_TOO_LONG";

export type LogDraftResult = { ok: true; content: LogContent } | { ok: false; error: LogDraftError };

export function validateLogDraft(draft: LogDraft): LogDraftResult {
  const startPage = parsePageInput(draft.startPage);
  if (startPage === undefined) return { ok: false, error: "START_PAGE" };
  const endPage = parsePageInput(draft.endPage);
  if (endPage === undefined) return { ok: false, error: "END_PAGE" };
  if (startPage !== null && endPage !== null && startPage > endPage) {
    return { ok: false, error: "PAGE_RANGE" };
  }
  if (draft.memo.length > MEMO_MAX) return { ok: false, error: "MEMO_TOO_LONG" };
  // 공백뿐인 메모는 서버도 null로 저장한다. 보내기 전에 같게 맞춘다
  const memo = draft.memo.trim() === "" ? null : draft.memo;
  return { ok: true, content: { startPage, endPage, memo } };
}

/**
 * 고른 카드의 한 줄 버튼 글자: 적은 쪽수·메모 요약. 아무것도 없으면 "쪽수·메모 적기".
 * 쪽수는 parsePageInput으로 읽어 숫자로 보여 주고, 잘못된 값이면 다시 확인하라고 알린다.
 */
export function draftSummary(draft: LogDraft): string {
  const start = parsePageInput(draft.startPage);
  const end = parsePageInput(draft.endPage);
  const parts: string[] = [];
  if (start === undefined || end === undefined) {
    parts.push("쪽수를 확인해 주세요");
  } else if (start !== null && end !== null) {
    parts.push(start === end ? `${start}쪽` : `${start}~${end}쪽`);
  } else if (start !== null) {
    parts.push(`${start}쪽부터`);
  } else if (end !== null) {
    parts.push(`${end}쪽까지`);
  }
  if (draft.memo.trim() !== "") parts.push("메모 있음");
  return parts.length > 0 ? parts.join(" · ") : "쪽수·메모 적기";
}

/** 꽂기 버튼 문구 (화면 아래 고정 버튼·시트 버튼 공용). retry는 실패한 책만 남아 다시 보내는 경우 */
export function submitLabel({ count, pending, retry }: { count: number; pending: boolean; retry: boolean }): string {
  if (pending) return "꽂는 중…";
  if (count === 0) return "책을 골라 주세요";
  return `${count}권 ${retry ? "다시 꽂기" : "꽂기"}`;
}

/** 입력 오류 문구 (합니다체) */
export function logDraftErrorMessage(error: LogDraftError): string {
  switch (error) {
    case "START_PAGE":
      return "시작 쪽은 1 이상의 숫자로 적어 주세요.";
    case "END_PAGE":
      return "끝 쪽은 1 이상의 숫자로 적어 주세요.";
    case "PAGE_RANGE":
      return "시작 쪽이 끝 쪽보다 클 수 없습니다.";
    case "MEMO_TOO_LONG":
      return `메모는 ${MEMO_MAX}자까지 적을 수 있습니다.`;
  }
}

/** 기록할 수 있는 책 목록: READING 먼저, PAUSED 뒤. 같은 id는 한 번만 */
export function orderLoggableBooks<T extends { userBookId: number }>(
  reading: readonly T[] | undefined,
  paused: readonly T[] | undefined,
): T[] {
  const seen = new Set<number>();
  const result: T[] = [];
  for (const book of [...(reading ?? []), ...(paused ?? [])]) {
    if (seen.has(book.userBookId)) continue;
    seen.add(book.userBookId);
    result.push(book);
  }
  return result;
}

/** 하루 기록을 남길 수 있는 서재 상태 (서버 규칙: 읽는 중·멈춤만). 다 읽은 책·읽고 싶은 책은 false */
export function isLoggableStatus(status: string): boolean {
  return status === "READING" || status === "PAUSED";
}

/**
 * 서재에서 넘긴 ?book= 값을 처음 고를 책 id로 쓸 수 있으면 그 id, 아니면 null.
 * 1 이상 정수(숫자만)이고, 기록할 수 있는 목록에 있고, 그 책이 읽는 중·멈춤일 때만 쓴다.
 * URL은 사용자가 고칠 수 있는 값이라 그대로 믿지 않는다 (다른 사용자의 id도 목록에 없으니 무시된다).
 */
export function parseBookParam(
  raw: string | null,
  books: readonly { userBookId: number; status: string }[] | undefined,
): number | null {
  if (!raw || !/^\d+$/.test(raw)) return null;
  const id = Number(raw);
  if (!Number.isSafeInteger(id) || id < 1) return null;
  const book = books?.find((b) => b.userBookId === id);
  return book && isLoggableStatus(book.status) ? id : null;
}

/** 서재 카드 링크의 스크린리더 이름. 제목이 없으면(도서 정보 실패·직접 등록) 대체 문구 */
export function logLinkLabel(title: string | null): string {
  return title ? `${title} 오늘 기록하기` : "이 책 오늘 기록하기";
}

/** 고른 책으로 스크롤할 때의 움직임. 사용자가 움직임 줄이기를 켰으면 부드러운 스크롤을 끈다 */
export function scrollBehaviorFor(prefersReducedMotion: boolean): "auto" | "smooth" {
  return prefersReducedMotion ? "auto" : "smooth";
}

/** 책 한 권의 기록 요청 결과 */
export type LogResult = { userBookId: number; ok: true } | { userBookId: number; ok: false; error: unknown };

/** 여러 권 결과를 성공한 id와 실패(id·오류)로 나눈다. 실패한 책만 화면에 남겨 다시 보낸다 */
export function splitResults(results: readonly LogResult[]): {
  succeeded: number[];
  failed: { userBookId: number; error: unknown }[];
} {
  const succeeded: number[] = [];
  const failed: { userBookId: number; error: unknown }[] = [];
  for (const r of results) {
    if (r.ok) succeeded.push(r.userBookId);
    else failed.push({ userBookId: r.userBookId, error: r.error });
  }
  return { succeeded, failed };
}

/**
 * 기록 화면 목록 = 이번 방문에 검색으로 담은(또는 상태를 바꿔 넣은) 책 + 읽는 중 + 멈춤 (#71).
 * 담은 책을 앞에 두고 같은 id는 처음 것만 남긴다. 담은 뒤 서버 목록을 다시 받아 같은 책이 들어와도
 * 한 번만 보이고 자리도 그대로라, 고르던 중에 카드가 움직이지 않는다
 */
export function mergeLoggableBooks<T extends { userBookId: number }>(
  added: readonly T[],
  reading: readonly T[] | undefined,
  paused: readonly T[] | undefined,
): T[] {
  return orderLoggableBooks([...added, ...(reading ?? [])], paused);
}

/**
 * 이미 서재에 있는 책(409 ALREADY_IN_SHELF)을 어떻게 할지. 409 응답에는 userBookId가 없어 내 목록에서 itemId로 찾는다.
 * - pick: 읽는 중·멈춤 → 그 책을 고른다
 * - reread: 다 읽음 → 다시 읽기(POST .../reread)를 권한다
 * - start-reading: 읽고 싶음 → 읽는 중으로 바꾸기(PATCH)를 권한다
 * - unknown: 목록에 없음 (목록을 못 받았거나 100권 밖)
 * 직접 등록한 책(itemId null)은 검색 결과와 같은 책일 수 없어 맞추지 않는다
 */
export type AlreadyInShelfAction =
  | { kind: "pick"; userBookId: number }
  | { kind: "reread"; userBookId: number }
  | { kind: "start-reading"; userBookId: number }
  | { kind: "unknown" };

export function alreadyInShelfAction(
  itemId: number,
  books: readonly { userBookId: number; status: string; itemId: number | null }[] | undefined,
): AlreadyInShelfAction {
  const book = books?.find((b) => b.itemId !== null && b.itemId === itemId);
  if (!book) return { kind: "unknown" };
  if (isLoggableStatus(book.status)) return { kind: "pick", userBookId: book.userBookId };
  if (book.status === "DONE") return { kind: "reread", userBookId: book.userBookId };
  if (book.status === "WISH") return { kind: "start-reading", userBookId: book.userBookId };
  return { kind: "unknown" };
}

/** 서재에 있는데 바로 고를 수 없는 책의 안내 (합니다체) */
export function alreadyInShelfMessage(kind: "reread" | "start-reading" | "unknown"): string {
  switch (kind) {
    case "reread":
      return "다 읽은 책입니다. 다시 읽기를 시작하면 바로 고를 수 있습니다.";
    case "start-reading":
      return "읽고 싶은 책에 담겨 있습니다. 읽는 중으로 바꾸면 바로 고를 수 있습니다.";
    case "unknown":
      return "이미 서재에 있는 책입니다. 서재에서 확인해 주세요.";
  }
}

/** 다 읽음·읽고 싶음 안내 아래 버튼 글자 */
export function resolveButtonLabel(kind: "reread" | "start-reading", pending: boolean): string {
  if (pending) return "바꾸는 중…";
  return kind === "reread" ? "다시 읽기 시작하고 고르기" : "읽는 중으로 바꾸고 고르기";
}

/** 검색 결과 행 버튼 글자. 위 목록에 이미 있는 책은 서버에 보내지 않고 고르기만 한다 */
export function finderButtonLabel({ inList, pending }: { inList: boolean; pending: boolean }): string {
  if (pending) return "담는 중…";
  return inList ? "목록에서 고르기" : "담고 고르기";
}

/**
 * 담기·읽는 중으로 바꾸기·다시 읽기 실패 중 이 화면에서 문구를 정하는 코드 (합니다체).
 * null이면 공통 문구(quickDoneErrorMessage: 네트워크·CSRF·도서 없음 등)로 넘긴다
 */
export function bookPickErrorText(code: string | undefined): string | null {
  switch (code) {
    case "READING_LIMIT_EXCEEDED":
      return "지금 10권을 읽고 있습니다. 한 권을 잠시 멈춤으로 바꿔 주세요.";
    case "INVALID_STATUS_TRANSITION":
      return "지금 상태에서는 바꿀 수 없습니다. 새로고침해 주세요.";
    case "NOT_FOUND":
      return "서재에서 찾을 수 없는 책입니다. 새로고침해 주세요.";
    default:
      return null;
  }
}

/**
 * 기록 화면 맨 위 검색창 (#71): 검색어에 글자가 있으면 목록 자리에 검색 결과를 보여 준다.
 * 공백뿐이면 검색하지 않으므로(useBookSearch도 trim 후 빈 값이면 요청하지 않는다) 목록 화면이다
 */
export function isSearching(input: string): boolean {
  return input.trim().length > 0;
}

/** 이미 남긴 기록의 쪽수·메모 (달력 응답 책등에 있는 값, #73) */
export type SavedLogContent = { startPage: number | null; endPage: number | null; memo: string | null };

/** 기존 기록 → 수정 입력 초기값. 숫자는 문자열로, 없는 값(null·undefined: 예전 서버 응답)은 빈 칸으로 (저장 시 validateLogDraft가 다시 null로 바꾼다) */
export function logDraftFromLog(log: SavedLogContent): LogDraft {
  return {
    startPage: log.startPage == null ? "" : String(log.startPage),
    endPage: log.endPage == null ? "" : String(log.endPage),
    memo: log.memo ?? "",
  };
}

/**
 * 기록 고치기·지우기 실패 중 이 화면에서 문구를 정하는 코드 (#73, 합니다체).
 * NOT_FOUND는 다른 기기에서 이미 지웠거나 남의 기록일 때 (서버는 둘을 구분하지 않는다).
 * null이면 공통 문구(quickDoneErrorMessage: 네트워크·CSRF 등)로 넘긴다
 */
export function logEditErrorText(code: string | undefined): string | null {
  switch (code) {
    case "NOT_FOUND":
      return "이미 지워졌거나 찾을 수 없는 기록입니다. 새로고침해 주세요.";
    case "INVALID_REQUEST":
      return "쪽수와 메모를 확인해 주세요.";
    default:
      return null;
  }
}
