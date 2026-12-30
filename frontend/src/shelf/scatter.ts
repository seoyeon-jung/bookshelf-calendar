/**
 * 하루 기록 없이 완독한 책을 월간 책장의 날짜 칸에 흩어 꽂는 자리 (#157). 화면에서만 정하고 저장하지 않는다.
 * (Node 확인 스크립트에서도 import하므로 다른 파일을 import하지 않는다)
 */

type FinishedBook = {
  userBookId: number;
  /** yyyy-MM-dd. DAY가 아니면 실제 날짜가 아니다 */
  finishedAt: string;
  finishedPrecision: "DAY" | "MONTH" | "YEAR";
};

/** 책과 날짜로 정하는 고정된 난수. 같은 책·같은 날이면 언제나 같은 값이라 다시 열어도 자리가 같다 */
function seeded(userBookId: number, date: string): number {
  let h = Math.imul(userBookId ^ 0x9e3779b9, 0x85ebca6b);
  for (const c of date) h = Math.imul(h ^ c.charCodeAt(0), 0x01000193);
  h = Math.imul(h ^ (h >>> 15), 0xc2b2ae35);
  return (h ^ (h >>> 13)) >>> 0;
}

/**
 * - 완독한 날짜를 아는 책(DAY)은 그날에
 * - 달만 아는 책은 책이 가장 적은 날 가운데 무작위로 (그래서 빈 날부터 찬다)
 * @param dates 꽂을 수 있는 날짜 (그 달의 오늘까지)
 * @param logged 날짜별 하루 기록 수
 * @returns 날짜 → 꽂을 책. 꽂을 날짜가 하나라도 있으면 책은 빠지지 않는다
 */
export function scatterBooks<B extends FinishedBook>(dates: string[], logged: ReadonlyMap<string, number>, books: B[]): Map<string, B[]> {
  const placed = new Map<string, B[]>();
  if (dates.length === 0) return placed;
  const count = new Map(dates.map((d) => [d, logged.get(d) ?? 0]));
  const put = (date: string, book: B) => {
    placed.set(date, [...(placed.get(date) ?? []), book]);
    count.set(date, (count.get(date) ?? 0) + 1);
  };
  const knowsDay = (b: B) => b.finishedPrecision === "DAY" && count.has(b.finishedAt);
  books.filter(knowsDay).forEach((b) => put(b.finishedAt, b));
  // 먼저 담은 책부터 정하므로 새 책을 등록해도 먼저 꽂힌 책은 움직이지 않는다
  const rest = books.filter((b) => !knowsDay(b)).sort((a, b) => a.userBookId - b.userBookId);
  for (const book of rest) {
    const fewest = Math.min(...count.values());
    const open = dates.filter((d) => count.get(d) === fewest);
    put(open.reduce((best, d) => (seeded(book.userBookId, d) < seeded(book.userBookId, best) ? d : best)), book);
  }
  return placed;
}
