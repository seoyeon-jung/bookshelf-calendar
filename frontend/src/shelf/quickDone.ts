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
