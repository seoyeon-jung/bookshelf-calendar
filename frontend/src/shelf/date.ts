/**
 * 달력 날짜 계산. 날짜는 모두 "yyyy-MM-dd", 월은 "yyyy-MM" 문자열로 주고받는다.
 * 계산은 UTC 기준 Date로만 해서 브라우저 시간대와 상관없이 같은 결과가 나온다.
 * (Node 확인 스크립트에서도 import하므로 다른 파일을 import하지 않는다)
 */

export const DAY_NAMES = ["일", "월", "화", "수", "목", "금", "토"] as const;

/** 한 화면에 그리는 칸 수: 6주 × 7일 */
export const GRID_DAYS = 42;

const pad = (n: number) => String(n).padStart(2, "0");

function toUtc(date: string): Date {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

function fromUtc(dt: Date): string {
  return `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}`;
}

/** 한국 시간(KST) 기준 오늘. 서버의 "미래 날짜 금지" 기준과 맞추기 위해 브라우저 시간대를 쓰지 않는다 */
export function todayKst(now: Date = new Date()): string {
  // en-CA 형식은 yyyy-MM-dd로 나온다
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Seoul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

export function monthOf(date: string): string {
  return date.slice(0, 7);
}

export function addDays(date: string, n: number): string {
  const dt = toUtc(date);
  dt.setUTCDate(dt.getUTCDate() + n);
  return fromUtc(dt);
}

export function addMonths(month: string, n: number): string {
  const [y, m] = month.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1 + n, 1));
  return `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}`;
}

/** 0 = 일요일 */
export function dayOfWeek(date: string): number {
  return toUtc(date).getUTCDay();
}

export function daysInMonth(month: string): number {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

/** "2026-11" → "2026년 11월" */
export function formatMonthTitle(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return `${y}년 ${m}월`;
}

/** "2026-11-22" → "11월 22일" */
export function formatMonthDay(date: string): string {
  const [, m, d] = date.split("-").map(Number);
  return `${m}월 ${d}일`;
}

export type GridCell = {
  date: string;
  /** 보고 있는 달의 날짜인지 (아니면 이웃 달 칸) */
  inMonth: boolean;
};

/** 그 달 1일이 들어 있는 주의 일요일부터 42칸 (6주) */
export function monthGrid(month: string): GridCell[] {
  const first = `${month}-01`;
  const start = addDays(first, -dayOfWeek(first));
  return Array.from({ length: GRID_DAYS }, (_, i) => {
    const date = addDays(start, i);
    return { date, inMonth: monthOf(date) === month };
  });
}
