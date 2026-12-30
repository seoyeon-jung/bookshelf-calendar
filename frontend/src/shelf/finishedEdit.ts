/**
 * 완독한 날 고치기·완독한 책에 읽은 날 추가의 입력 계산 (#159). 날짜는 "yyyy-MM-dd", 오늘은 todayKst()로 받는다.
 * (Node 확인 스크립트에서도 import하므로 화면 코드를 import하지 않는다)
 */
import { formatMonthDay, daysInMonth } from "./date.ts";
import { selectableMonths } from "./quickDone.ts";
import { yearOf } from "./year.ts";

type Precision = "DAY" | "MONTH" | "YEAR";

/** 서버가 받는 가장 이른 완독 연도 (빠른 등록과 같음) */
const MIN_FINISHED_YEAR = 2000;

/** 화면 입력값. 고르지 않은 값은 "" */
export type FinishedDraft = { precision: Precision; date: string; year: string; month: string };

/** 서버에 보내는 완독 시점: 셋 중 정확히 하나 */
export type FinishedValue = { finishedDate: string } | { finishedMonth: string } | { finishedYear: number };

/** 지금 완독 시점 → 입력 초기값. MONTH·YEAR의 날짜는 저장용 1일이라 날짜 칸을 채우지 않는다 */
export function draftFromFinished(finishedAt: string, precision: Precision): FinishedDraft {
  return {
    precision,
    date: precision === "DAY" ? finishedAt : "",
    year: finishedAt.slice(0, 4),
    month: precision === "YEAR" ? "" : finishedAt.slice(5, 7),
  };
}

/** 고를 수 있는 연도: 올해부터 2000년까지 */
export function finishedYears(today: string): string[] {
  const last = yearOf(today);
  return Array.from({ length: last - MIN_FINISHED_YEAR + 1 }, (_, i) => String(last - i));
}

/** 그 해에 고를 수 있는 달 ("01"~). 올해는 이번 달까지 */
export function finishedMonths(year: string, today: string): string[] {
  return selectableMonths(today, Number(year)).map((m) => m.slice(5, 7));
}

/** 입력값 → 보낼 값. 아직 다 고르지 않았거나 고를 수 없는 값이면 null */
export function finishedValue(draft: FinishedDraft, today: string): FinishedValue | null {
  switch (draft.precision) {
    case "DAY":
      return draft.date !== "" && draft.date <= today && draft.date >= `${MIN_FINISHED_YEAR}-01-01` ? { finishedDate: draft.date } : null;
    case "MONTH":
      return finishedMonths(draft.year, today).includes(draft.month) ? { finishedMonth: `${draft.year}-${draft.month}` } : null;
    case "YEAR":
      return { finishedYear: Number(draft.year) };
  }
}

/** 고친 뒤 알림. 다른 해로도 고칠 수 있어 연도를 함께 적는다 */
export function finishedChangedText(value: FinishedValue): string {
  if ("finishedDate" in value) return `${value.finishedDate.slice(0, 4)}년 ${formatMonthDay(value.finishedDate)} 완독으로 고쳤습니다.`;
  if ("finishedMonth" in value) return `${value.finishedMonth.slice(0, 4)}년 ${Number(value.finishedMonth.slice(5))}월 완독으로 고쳤습니다.`;
  return `${value.finishedYear}년 완독으로 고쳤습니다.`;
}

/** 읽은 날로 추가할 수 있는 가장 늦은 날: 완독 시점(달만 알면 말일, 해만 알면 12월 31일)과 오늘 중 이른 날 */
export function latestReadDate(finishedAt: string, precision: Precision, today: string): string {
  const month = finishedAt.slice(0, 7);
  const latest =
    precision === "DAY" ? finishedAt : precision === "MONTH" ? `${month}-${daysInMonth(month)}` : `${finishedAt.slice(0, 4)}-12-31`;
  return latest < today ? latest : today;
}

/** 날짜 고치기 실패 중 이 화면에서 문구를 정하는 코드 (합니다체). null이면 공통 문구로 넘긴다 */
export function dateEditErrorText(code: string | undefined): string | null {
  switch (code) {
    case "FINISH_BEFORE_LAST_LOG":
      return "이 책의 마지막 하루 기록보다 빠른 날에는 완독할 수 없습니다. 하루 기록의 날짜를 먼저 확인해 주세요.";
    case "READ_DATE_AFTER_FINISH":
      return "완독한 날보다 늦은 날짜입니다. 완독한 날을 먼저 고쳐 주세요.";
    case "CYCLE_ORDER_CONFLICT":
    case "READ_DATE_BEFORE_PREVIOUS_CYCLE":
      return "다시 읽은 책은 앞뒤로 읽은 날짜와 순서가 맞아야 합니다. 날짜를 확인해 주세요.";
    case "LOG_ALREADY_EXISTS":
      return "그날에는 이미 이 책의 기록이 있습니다.";
    case "FUTURE_READ_DATE":
      return "오늘 이후 날짜는 고를 수 없습니다.";
    case "CYCLE_NOT_FINISHED":
      return "완독한 책이 아닙니다. 새로고침해 주세요.";
    default:
      return null;
  }
}
