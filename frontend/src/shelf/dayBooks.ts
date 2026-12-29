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

/** 제목 종이(제첨)와 책 가장자리 사이(px). 얇은 책은 글자 자리를 지키려고 붙인다 */
export function labelInset(width: number): number {
  return width >= TITLE_COLUMN + 4 ? 2 : 0;
}

/** 세로 제목을 몇 줄로 쓸지. 줄이 반만 보이지 않게 종이에 온전히 들어가는 만큼만 */
export function titleColumns(width: number): number {
  return Math.min(3, Math.max(1, Math.floor((width - 2 * labelInset(width)) / TITLE_COLUMN)));
}

/** 세로 글자 한 자의 높이(px): 12px 글자 - 자간 0.5px */
const CHAR = 11.5;

/**
 * 제목 종이의 글자 영역: 한 줄에 다 들어가면 한 줄, 넘치면 책 폭이 허락하는 만큼 줄을 늘린다.
 * @param height 책 높이(px). 위아래 천 7px씩과 종이 여백 3px씩을 뺀다
 */
export function titleBox(title: string, width: number, height: number): { columns: number; height: number } {
  const room = height - 20;
  const needed = Math.ceil((Array.from(title).length * CHAR) / room);
  return { columns: Math.min(titleColumns(width), Math.max(1, needed)), height: room };
}

/** 책 높이(px). 분량이 큰 책일수록 높다. 130px 칸에서 날짜 숫자 아래까지 온다 */
const HEIGHT_BY_LEVEL: Record<number, number> = { 1: 90, 2: 95, 3: 100, 4: 105 };

export function standingHeight(heightLevel: number): number {
  return HEIGHT_BY_LEVEL[heightLevel] ?? HEIGHT_BY_LEVEL[2];
}
