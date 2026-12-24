/**
 * 월간 책장의 날짜 칸에 세워 꽂는 책 (#106): 두께 = 그날 읽은 쪽수.
 * 책등에 제목을 세로로 쓰므로 글자 한 줄이 들어가는 14px 아래로는 줄이지 않는다.
 * (Node 확인 스크립트에서도 import하므로 다른 파일을 import하지 않는다)
 */

const MIN_THICKNESS = 14;
const MAX_THICKNESS = 42;
/** 쪽수를 안 적은 날 (40쪽 읽은 날과 같다) */
const DEFAULT_THICKNESS = 20;
/** 책 사이 틈(px). CSS의 gap과 같아야 한다 */
const GAP = 1;
/** 한 칸에 꽂는 최대 권수. 나머지는 "+N" */
const MAX_BOOKS = 3;
/** 세로 제목 한 줄의 폭(px). CSS의 line-height와 같아야 한다 */
export const TITLE_COLUMN = 13;

/** 그날 읽은 쪽수 → 책 두께(px): 12 + 쪽수/5, 14~42 */
export function pagesThickness(pagesRead: number | null): number {
  if (pagesRead === null) return DEFAULT_THICKNESS;
  return Math.min(MAX_THICKNESS, Math.max(MIN_THICKNESS, Math.round(12 + pagesRead / 5)));
}

/** 칸보다 넓으면 최소 두께는 지키고, 그보다 두꺼운 부분만 같은 비율로 줄인다 (많이 읽은 책이 여전히 더 두껍다) */
export function fitThickness(widths: number[], available: number): number[] {
  const room = available - GAP * (widths.length - 1);
  const total = widths.reduce((sum, w) => sum + w, 0);
  if (total <= room) return widths;
  const min = MIN_THICKNESS * widths.length;
  const ratio = Math.max(0, room - min) / (total - min);
  return widths.map((w) => Math.floor(MIN_THICKNESS + (w - MIN_THICKNESS) * ratio));
}

export type DayBooks<S> = {
  shown: { spine: S; width: number }[];
  /** 자리가 없어 꽂지 못한 권수 ("+N") */
  hidden: number;
};

/**
 * 그날 책 가운데 꽂을 책과 두께. 앞에서부터 3권까지, 좁은 휴대폰이라 최소 두께로도 안 들어가면 더 적게 꽂는다
 * @param available 날짜 칸 안쪽 너비(px)
 */
export function dayBooks<S extends { pagesRead: number | null }>(spines: S[], available: number): DayBooks<S> {
  const capacity = Math.floor((available + GAP) / (MIN_THICKNESS + GAP));
  const picked = spines.slice(0, Math.max(1, Math.min(MAX_BOOKS, capacity)));
  const widths = fitThickness(
    picked.map((s) => pagesThickness(s.pagesRead)),
    available,
  );
  return { shown: picked.map((spine, i) => ({ spine, width: widths[i] })), hidden: spines.length - picked.length };
}

/** 세로 제목을 몇 줄로 쓸지. 줄이 반만 보이지 않게 두께에 온전히 들어가는 만큼만 */
export function titleColumns(width: number): number {
  return Math.min(3, Math.max(1, Math.floor((width - 1) / TITLE_COLUMN)));
}

/** 책 높이(px). 분량이 큰 책일수록 높다 */
const HEIGHT_BY_LEVEL: Record<number, number> = { 1: 80, 2: 86, 3: 91, 4: 96 };

export function standingHeight(heightLevel: number): number {
  return HEIGHT_BY_LEVEL[heightLevel] ?? HEIGHT_BY_LEVEL[2];
}

// ---- 소품 ----

const DECOR_KINDS = ["cat", "plant", "mug", "lamp"] as const;
const DECOR_PER_MONTH = 2;
const DECOR_MIN_SPAN = 2;

export type DecorSpot = {
  /** 몇째 주 (0부터) */
  week: number;
  /** 빈 자리의 시작 칸과 길이. 소품은 그 가운데에 놓는다 */
  startCol: number;
  span: number;
  kind: (typeof DECOR_KINDS)[number];
};

/** 소품 자리: 책 없는 칸이 두 칸 이상 이어진 주 가운데 넓은 곳부터 한 달에 두 개. 종류는 달로 정해 다시 열어도 같다 */
export function decorSpots(weeks: { spines: unknown[] }[][], month: string): DecorSpot[] {
  const widest = weeks.map((cells, week) => {
    let best = { week, startCol: 0, span: 0 };
    let start = 0;
    cells.forEach((cell, col) => {
      if (cell.spines.length > 0) start = col + 1;
      else if (col + 1 - start > best.span) best = { week, startCol: start, span: col + 1 - start };
    });
    return best;
  });
  const first = Number(month.slice(5, 7));
  return widest
    .filter((spot) => spot.span >= DECOR_MIN_SPAN)
    .sort((a, b) => b.span - a.span || a.week - b.week)
    .slice(0, DECOR_PER_MONTH)
    .sort((a, b) => a.week - b.week)
    .map((spot, i) => ({ ...spot, kind: DECOR_KINDS[(first + i) % DECOR_KINDS.length] }));
}
