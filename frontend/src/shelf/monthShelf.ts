/**
 * 월간 책장 첫 화면 계산 (#75): 요약 줄, 펼쳐둔 책 카드 표시 개수, 작은 책등 색.
 * 이미 받은 달력 응답·읽는 중 목록만 쓴다 (새 API·YES24 조회 없음)
 * (Node 확인 스크립트에서도 import하므로 같은 폴더 파일만 .ts 확장자로 import한다)
 */
import { spineColorKey } from "./spineSize.ts";

/** 계산에 필요한 필드만 (CalendarDay와 구조가 같으면 그대로 넘길 수 있다) */
export type SummaryDay = {
  spines: { userBookId: number; color: string }[];
};

export type MonthSummary = {
  /** 기록이 있는 날 수 */
  recordDays: number;
  /** 서로 다른 책 수 (userBookId 기준. 같은 책의 1·2회독도 1권) */
  bookCount: number;
};

export function monthSummary(days: SummaryDay[]): MonthSummary {
  const books = new Set(days.flatMap((d) => d.spines.map((s) => s.userBookId)));
  return { recordDays: days.length, bookCount: books.size };
}

/** 요약 줄. count는 화면에서 "{label} <b>{days}</b> 동안 <b>{books}</b>을 펼쳤습니다"로 그린다 */
export type SummaryLine =
  | { kind: "text"; text: string }
  | { kind: "count"; label: string; days: string; books: string };

/**
 * month·currentMonth는 yyyy-MM (문자열 비교로 앞뒤를 가린다)
 * @param finished 하루 기록 없이 그 달에 완독한 권수 (#157). 하루 기록이 하나도 없을 때만 문구에 쓴다
 */
export function summaryLine(month: string, currentMonth: string, summary: MonthSummary, finished = 0): SummaryLine {
  const isCurrent = month === currentMonth;
  const monthName = `${Number(month.slice(5))}월에는`;
  if (month > currentMonth) return { kind: "text", text: "아직 오지 않은 달입니다." };
  if (summary.recordDays === 0 && finished > 0) {
    return { kind: "text", text: `${isCurrent ? "이번 달에는" : monthName} ${finished}권을 완독했습니다.` };
  }
  if (summary.recordDays === 0) {
    return { kind: "text", text: `${isCurrent ? "이번 달에는 아직" : monthName} 기록이 없습니다.` };
  }
  return {
    kind: "count",
    label: isCurrent ? "이번 달" : monthName,
    days: `${summary.recordDays}일`,
    books: `${summary.bookCount}권`,
  };
}

/** 펼쳐둔 책 카드에 처음 보이는 권수 (나머지는 "+N권") */
export const READING_PREVIEW_COUNT = 4;

export function readingPreview<T>(items: T[], max = READING_PREVIEW_COUNT): { shown: T[]; more: number } {
  return { shown: items.slice(0, max), more: Math.max(0, items.length - max) };
}

/**
 * 작은 책등 색 키: 이번 달 달력에 같은 책(userBookId)이 있으면 서버가 정한 색(선반 책등과 같은 색),
 * 없으면 기존 규칙(userBookId를 6색에 나눔)
 */
export function miniSpineColor(userBookId: number, days: SummaryDay[]): string {
  for (const d of days) {
    const hit = d.spines.find((s) => s.userBookId === userBookId);
    if (hit) return hit.color;
  }
  return spineColorKey(userBookId);
}
