/**
 * 월간 책장의 날짜 칸에 꽂는 앞표지 (#153): 모두 같은 크기로, 하루 2권까지 위아래로 쌓는다.
 * 아래쪽에는 세로로 꽂는 옛 책(OldBook)의 제목 자리 계산이 있다.
 * (Node 확인 스크립트에서도 import하므로 확장자를 붙인 shelf/* 파일만 import한다)
 */
import { coverHeight } from "./coverImage.ts";

/** 하루에 보여 주는 최대 권수. 나머지는 "+N" */
const MAX_BOOKS = 2;
/** 위아래 표지 사이 틈(px). CSS의 gap과 같아야 한다. 2회독 띠(3px)가 들어간다 */
const GAP = 5;
/** 2회독 띠가 표지 위로 나오는 높이(px). ShelfCover.module.css와 같다 */
const REREAD_BAND = 3;
/** 날짜 숫자 자리와 바닥 여백(px). WeekShelf.module.css와 같다 */
const HEAD = 22;
const FLOOR = 4;

/** 표지 폭(px): 날짜 칸 안쪽 너비에서 좌우 1px씩 뺀다 */
export function dayCoverWidth(cellWidth: number): number {
  return Math.max(1, Math.floor(cellWidth) - 2);
}

export type DayBooks<S> = {
  /** 앞에서부터 꽂는다 (첫 책이 아래) */
  shown: S[];
  /** 자리가 없어 꽂지 못한 권수 ("+N") */
  hidden: number;
};

export function dayBooks<S>(spines: S[]): DayBooks<S> {
  const shown = spines.slice(0, MAX_BOOKS);
  return { shown, hidden: spines.length - shown.length };
}

/** 한 주의 줄 높이(px). 그 주에 2권 이상 읽은 날이 있을 때만 두 권 높이가 된다 */
export function weekHeight(days: { spines: unknown[] }[], cellWidth: number): number {
  const stack = Math.max(1, ...days.map((d) => dayBooks(d.spines).shown.length));
  return HEAD + REREAD_BAND + stack * coverHeight(dayCoverWidth(cellWidth)) + (stack - 1) * GAP + FLOOR;
}

// ---- 세로로 꽂는 옛 책 (OldBook: 시작 화면, 서재 디자인 고르기) ----

/** 세로 제목 한 줄의 폭(px). CSS의 line-height와 같아야 한다 */
export const TITLE_COLUMN = 13;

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
