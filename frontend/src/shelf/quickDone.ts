/**
 * 빠른 등록(올해 읽은 책 꽂기)의 달 계산. 월은 "yyyy-MM", 오늘은 "yyyy-MM-dd"(KST, todayKst())로 받는다.
 * (Node 확인 스크립트에서도 import하므로 다른 파일을 import하지 않는다)
 */
import { isPastYear, yearOf } from "./year.ts";

/** 고를 수 있는 완독 월: 올해는 1월부터 이번 달까지 (서버는 미래 달을 400으로 거절한다), 지난 해는 열두 달 모두 (#119) */
export function selectableMonths(today: string, year: number = yearOf(today)): string[] {
  const last = isPastYear(year, today) ? 12 : Number(today.slice(5, 7));
  return Array.from({ length: last }, (_, i) => `${year}-${String(i + 1).padStart(2, "0")}`);
}

/** "2026-03" → "3월" */
export function monthLabel(month: string): string {
  return `${Number(month.slice(5, 7))}월`;
}

/** 달을 모르는 완독(YEAR)의 이름: "2026" → "2026 언젠가" */
export function somedayLabel(year: string): string {
  return `${year} 언젠가`;
}

/** 검색 결과 행의 꽂기 버튼 상태 (#56) */
export type QuickAddState = "added" | "pending" | "needs-pick" | "ready";

/**
 * 결과 행 버튼 상태. 우선순위: 이번 방문에 꽂음 > 꽂는 중 > 달을 아직 안 고름 > 탭 한 번으로 꽂기 가능.
 * needs-pick이면 지금처럼 책 선택 → 달 선택으로 간다
 */
export function quickAddState(
  itemId: number,
  hasPick: boolean,
  pendingIds: ReadonlySet<number>,
  addedIds: ReadonlySet<number>,
): QuickAddState {
  if (addedIds.has(itemId)) return "added";
  if (pendingIds.has(itemId)) return "pending";
  if (!hasPick) return "needs-pick";
  return "ready";
}

/** 상단 고정 바 문구 "3권 꽂음". 0권이면 null(바를 숨긴다) */
export function addedSummary(count: number): string | null {
  return count > 0 ? `${count}권 꽂음` : null;
}

/** 검색창 아래 한 줄 (#60). count는 978/979로 거른 뒤 화면에 보이는 권수 */
export function searchCountLine(count: number): string {
  return `검색 결과 ${count}권 · 달력·굿즈는 자동으로 빠집니다`;
}

/** 결과 카드 오른쪽 상태 글자 (#60) */
export function quickAddStateText(state: QuickAddState): string {
  switch (state) {
    case "needs-pick":
      return "선택";
    case "ready":
      return "꽂기";
    case "pending":
      return "꽂는 중…";
    case "added":
      return "꽂았습니다";
  }
}

/** 꽂은 뒤 알림. 위시리스트에 있던 책이면 옮겼다는 문장을 붙인다 ("3월에 꽂았습니다. 위시리스트에서 옮겼습니다.") */
export function addedNotice(label: string, fromWish: boolean): string {
  return `${label}에 꽂았습니다.${fromWish ? " 위시리스트에서 옮겼습니다." : ""}`;
}

/**
 * "방금 꽂은 책" 선반에 세울 책. 최신순 목록을 받아 꽂은 순서(오래된 책이 왼쪽)로 돌려준다.
 * 다 못 세우면(visible < 권수) 가장 최근에 꽂은 visible권만 남긴다 (나머지는 "+N")
 */
export function recentShelfBooks<T>(newestFirst: readonly T[], visible: number): T[] {
  return newestFirst.slice(0, Math.max(0, visible)).reverse();
}

/**
 * 완독 시점 표시. MONTH·YEAR는 finishedAt이 그 달 1일·그 해 1월 1일로 저장된 값이라 날짜로 보여주지 않는다.
 * DAY "2026-03-14", MONTH "2026-03", YEAR "2026" (서재 목록 "1회독 · 2026 완독", #50)
 */
export function finishedLabel(finishedAt: string, precision: "DAY" | "MONTH" | "YEAR" | null): string {
  switch (precision) {
    case "MONTH":
      return finishedAt.slice(0, 7);
    case "YEAR":
      return finishedAt.slice(0, 4);
    default:
      return finishedAt;
  }
}
