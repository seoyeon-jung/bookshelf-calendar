/**
 * 빠른 등록(올해 읽은 책 꽂기)의 달 계산. 월은 "yyyy-MM", 오늘은 "yyyy-MM-dd"(KST, todayKst())로 받는다.
 * (Node 확인 스크립트에서도 import하므로 다른 파일을 import하지 않는다)
 */

/** 고를 수 있는 완독 월: 올해 1월부터 이번 달까지 (서버는 미래 달을 400으로 거절한다) */
export function selectableMonths(today: string): string[] {
  const year = today.slice(0, 4);
  const thisMonth = Number(today.slice(5, 7));
  return Array.from({ length: thisMonth }, (_, i) => `${year}-${String(i + 1).padStart(2, "0")}`);
}

/** "2026-03" → "3월" */
export function monthLabel(month: string): string {
  return `${Number(month.slice(5, 7))}월`;
}

/** 달을 모르는 완독(YEAR)의 이름: "2026" → "2026 언젠가" */
export function somedayLabel(year: string): string {
  return `${year} 언젠가`;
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
