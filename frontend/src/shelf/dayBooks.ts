/**
 * 월간 책장의 날짜 칸에 세워 꽂는 책 (#153): 높이는 모두 같고, 폭은 예스24 책등 이미지의 실제 비율.
 * 읽은 쪽수와 상관없어서 같은 책은 날마다 같은 크기다.
 * 아래쪽에는 직접 그리는 옛 책(OldBook)의 제목 자리 계산이 있다.
 * (Node 확인 스크립트에서도 import하므로 확장자를 붙인 shelf/* 파일만 import한다)
 */
import { imageStatus, ratioWidth, widthCapFor, type SpineImageState } from "./spineImage.ts";

/** 책 높이(px). 130px 칸에서 날짜 숫자(22px) 아래까지 온다 */
export const DAY_SPINE_HEIGHT = 100;
/** 책등 이미지의 최소 폭(px). 실제 비율대로면 아주 얇은 책도 보이게 */
const IMAGE_MIN = 10;
/** 이미지가 없는 책과 불러오는 중인 자리의 폭(px). 세로 제목 한 줄이 들어가고, 390px 화면에서 세 권이 꽂힌다 */
const COLOR_WIDTH = 14;
/** 책 사이 틈(px). CSS의 gap과 같아야 한다 */
const GAP = 1;
/** 한 칸에 꽂는 최대 권수. 나머지는 "+N" */
const MAX_BOOKS = 3;
/** 세로 제목 한 줄의 폭(px). CSS의 line-height와 같아야 한다 */
export const TITLE_COLUMN = 13;

export type DaySpine = { kind: "image" | "color"; width: number; loading: boolean };

/** 책 한 권의 모양과 폭. 책등이 없거나 못 불러오거나 '이미지 준비중' 그림이면 색 책 */
export function daySpine(spineUrl: string | null, image: SpineImageState | undefined): DaySpine {
  const status = spineUrl === null ? "fallback" : imageStatus(image);
  if (status === "ok" && image?.kind === "loaded") {
    const width = ratioWidth(image.naturalWidth, image.naturalHeight, DAY_SPINE_HEIGHT);
    return { kind: "image", width: Math.min(widthCapFor(DAY_SPINE_HEIGHT), Math.max(IMAGE_MIN, width)), loading: false };
  }
  return { kind: status === "loading" ? "image" : "color", width: COLOR_WIDTH, loading: status === "loading" };
}

export type DayBooks<B> = {
  shown: B[];
  /** 자리가 없어 꽂지 못한 권수 ("+N") */
  hidden: number;
};

/**
 * 그날 책 가운데 꽂을 책. 앞에서부터 3권까지, 칸을 넘으면 더 적게 꽂는다 (한 권은 항상 꽂는다)
 * @param available 날짜 칸 안쪽 너비(px)
 */
export function dayBooks<B extends { width: number }>(books: B[], available: number): DayBooks<B> {
  let count = 0;
  let used = -GAP;
  while (count < Math.min(MAX_BOOKS, books.length) && (count === 0 || used + GAP + books[count].width <= available)) {
    used += GAP + books[count].width;
    count++;
  }
  return { shown: books.slice(0, count), hidden: books.length - count };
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
