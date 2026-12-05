/**
 * 공유 이미지 배치 계산 (#54, 기획서 4.8). 좌표·크기·문구만 계산하고 DOM·canvas는 쓰지 않는다.
 * 그리기는 shareImageDraw.ts가 이 결과를 그대로 칠한다. 확인 스크립트(Node)에서도 import한다.
 *
 * 책등 두께·"+N"·눕힌 책 규칙은 화면과 같게, 화면 단위(390px 기준 px)로 fitSpines 등을 호출한 뒤
 * 배율(scale)을 곱해 캔버스 좌표로 바꾼다.
 */
import type { YearShelf } from "../api/yearShelf.ts";
import { spineHeight } from "./spineSize.ts";
import {
  MORE_BADGE_WIDTH,
  SHELF_SPINE_AREA,
  YEAR_SPINE_GAP,
  fitSpines,
  lyingStackWidth,
  lyingThickness,
  propKind,
  yearSummary,
  type PropKind,
} from "./yearShelf.ts";

export type ShareRatio = "9x16" | "1x1";

export const CANVAS_SIZE: Record<ShareRatio, { width: number; height: number }> = {
  "9x16": { width: 1080, height: 1920 },
  "1x1": { width: 1080, height: 1080 },
};

/** 글자 폭 측정 (브라우저: ctx.measureText, 확인 스크립트: 가짜 함수) */
export type Measure = (text: string, fontPx: number) => number;

/** 그리기에 필요한 연간 책장 응답 필드 (useYearShelf 응답을 그대로 넘긴다) */
export type ShareInput = Pick<YearShelf, "year" | "months" | "someday" | "reading" | "summary" | "attribution">;

export type Rect = { x: number; y: number; w: number; h: number };

export type TextBox = { text: string; x: number; y: number; fontPx: number; align: "left" | "center" | "right" };

export type SpineBox = Rect & {
  /** 책등 색 토큰 번호 1~6 (--spine-N) */
  colorIndex: number;
  /** 2회독 이상: 책등 윗줄 */
  reread: boolean;
  /** 잘린 세로 제목. 제목이 없거나 책등이 가늘면 null (색만) */
  title: string | null;
  /** 세로 제목 글자 크기(px). 제목이 null이면 0 */
  fontPx: number;
};

export type LyingBox = Rect & { colorIndex: number };

export type MoreBadge = { x: number; w: number; /** 글자 기준선 */ y: number; text: string; fontPx: number };

export type ShelfBox = {
  key: number | "someday";
  /** "3월". 달 모름 선반은 null (이름 없음) */
  label: TextBox | null;
  /** 선반 한 칸 전체 (이름 칸 포함) */
  row: Rect;
  /** 선반 안쪽 배경 */
  body: Rect;
  /** 책등이 서는 영역 (바닥 = 받침 윗면) */
  area: Rect;
  /** 받침 */
  board: Rect;
  spines: SpineBox[];
  more: MoreBadge | null;
  /** 지금 읽는 책 (12월 선반 끝, 아래에서 위로) */
  lying: LyingBox[];
  /** 책이 없는 달의 소품 */
  prop: { kind: PropKind; box: Rect } | null;
};

export type ShareLayout = {
  ratio: ShareRatio;
  width: number;
  height: number;
  /** 화면 px → 캔버스 px 배율 */
  scale: number;
  title: TextBox;
  /** 완독 0권이면 null (버튼이 나오지 않으므로 보통은 없음) */
  summary: TextBox | null;
  shelves: ShelfBox[];
  watermark: TextBox;
  attribution: TextBox;
};

/** 세로 제목 위아래 여백(px, 캔버스). 그리기도 같은 값으로 시작 위치를 정한다 */
export const TITLE_PAD = 6;
/** 세로 제목 최소·최대 글자 크기(px, 캔버스) */
const TITLE_MIN_FONT = 10;
const TITLE_MAX_FONT = 18;

/** 소품 기준 크기(화면 px). ShelfProp.module.css와 비슷한 크기 */
const PROP_SIZE: Record<PropKind, { w: number; h: number }> = {
  plant: { w: 20, h: 44 },
  bookend: { w: 22, h: 34 },
  frame: { w: 34, h: 40 },
};

type Grid = {
  scale: number;
  padX: number;
  /** 달 이름 칸 너비 */
  labelW: number;
  labelFont: number;
  /** 선반 안쪽 좌우 여백 */
  innerPadX: number;
  /** 선반 안쪽 위 여백 */
  topPad: number;
  boardH: number;
  shelvesTop: number;
  pitch: number;
  /** 1: 13줄, 2: 1~6월 | 7~12월 + 달 모름 전체 너비 */
  columns: 1 | 2;
  colGap: number;
  title: Omit<TextBox, "text">;
  summary: Omit<TextBox, "text">;
  watermark: Omit<TextBox, "text">;
  attribution: Omit<TextBox, "text">;
};

const GRID: Record<ShareRatio, Grid> = {
  // 13줄: 300 + 12×110 + 103 = 1723 < 워터마크 윗선 1762
  "9x16": {
    scale: 1.5,
    padX: 72,
    labelW: 96,
    labelFont: 28,
    innerPadX: 8,
    topPad: 6,
    boardH: 10,
    shelvesTop: 300,
    pitch: 110,
    columns: 1,
    colGap: 0,
    title: { x: 540, y: 170, fontPx: 68, align: "center" },
    summary: { x: 540, y: 236, fontPx: 34, align: "center" },
    watermark: { x: 540, y: 1810, fontPx: 48, align: "center" },
    attribution: { x: 540, y: 1860, fontPx: 22, align: "center" },
  },
  // 7줄: 176 + 6×112 + 88.4 = 936.4 < 워터마크 윗선 1000
  "1x1": {
    scale: 1.3,
    padX: 48,
    labelW: 64,
    labelFont: 24,
    innerPadX: 8,
    topPad: 5,
    boardH: 8,
    shelvesTop: 176,
    pitch: 112,
    columns: 2,
    colGap: 32,
    title: { x: 48, y: 96, fontPx: 52, align: "left" },
    summary: { x: 48, y: 146, fontPx: 26, align: "left" },
    watermark: { x: 48, y: 1036, fontPx: 36, align: "left" },
    attribution: { x: 1032, y: 1036, fontPx: 18, align: "right" },
  },
};

/** 색 토큰 키("spine-3") → 번호 3. 모르는 값이면 1 (spineColorVar와 같은 규칙) */
export function spineColorIndex(key: string): number {
  const n = Number(/^spine-(\d)$/.exec(key)?.[1]);
  return n >= 1 && n <= 6 ? n : 1;
}

/** 저장 파일 이름. 예: 독서잉-2026-책장-9x16.png */
export function shareFileName(year: number, ratio: ShareRatio): string {
  return `독서잉-${year}-책장-${ratio}.png`;
}

/** 책등 두께(캔버스 px)에 맞는 세로 제목 글자 크기. 너무 가늘면(글자 10px 미만) null = 제목 생략 */
export function spineTitleFont(spineWidth: number): number | null {
  const px = Math.min(TITLE_MAX_FONT, Math.floor(spineWidth * 0.7));
  return px >= TITLE_MIN_FONT ? px : null;
}

/**
 * 세로 제목을 maxLen 안에 맞춘다. 다 들어가면 그대로, 아니면 뒤에서부터 잘라 "…"을 붙인다.
 * 글자는 코드 포인트 단위로 자른다 (서로게이트 쌍을 쪼개지 않는다).
 * 제목이 없거나, 한 글자 + "…"도 안 들어가면 null.
 */
export function fitVerticalTitle(title: string | null, maxLen: number, fontPx: number, measure: Measure): string | null {
  const text = title?.trim() ?? "";
  if (text === "") return null;
  if (measure(text, fontPx) <= maxLen) return text;
  const chars = Array.from(text);
  for (let n = chars.length - 1; n >= 1; n--) {
    const cut = `${chars.slice(0, n).join("").trimEnd()}…`;
    if (measure(cut, fontPx) <= maxLen) return cut;
  }
  return null;
}

function summaryText(data: ShareInput): string | null {
  const s = yearSummary(data.summary);
  if (s.empty) return null;
  return s.mostRead ? `${s.total} · 가장 많이 읽은 달 ${s.mostRead}` : s.total;
}

type ShelfSource = {
  key: number | "someday";
  books: ShareInput["months"][number]["books"];
  reading: ShareInput["reading"];
};

/** 선반 한 칸 배치. x0~x0+width 가로, top부터 세로 */
function layoutShelf(src: ShelfSource, g: Grid, x0: number, width: number, top: number, measure: Measure): ShelfBox {
  const S = g.scale;
  const spineArea = SHELF_SPINE_AREA * S;
  const body: Rect = { x: x0 + g.labelW, y: top, w: width - g.labelW, h: g.topPad + spineArea };
  const area: Rect = { x: body.x + g.innerPadX, y: top + g.topPad, w: body.w - 2 * g.innerPadX, h: spineArea };
  const board: Rect = { x: body.x, y: body.y + body.h, w: body.w, h: g.boardH };
  const row: Rect = { x: x0, y: top, w: width, h: body.h + g.boardH };
  const floor = area.y + area.h;

  const label: TextBox | null =
    src.key === "someday"
      ? null
      : { text: `${src.key}월`, x: x0 + g.labelW - 12, y: floor - 6, fontPx: g.labelFont, align: "right" };

  // 화면 단위로 fitSpines (눕힌 책 더미 너비를 먼저 뺀다)
  const lengths = src.reading.map((b) => spineHeight(b.heightLevel));
  const fit = fitSpines(src.books.length, Math.max(0, area.w / S - lyingStackWidth(lengths)));
  const step = (fit.width + YEAR_SPINE_GAP) * S;

  const spines: SpineBox[] = src.books.slice(0, fit.visible).map((b, i) => {
    const w = fit.width * S;
    const h = spineHeight(b.heightLevel) * S;
    const fontPx = spineTitleFont(w);
    const title = fontPx === null ? null : fitVerticalTitle(b.title, h - 2 * TITLE_PAD, fontPx, measure);
    return {
      x: area.x + i * step,
      y: floor - h,
      w,
      h,
      colorIndex: spineColorIndex(b.color),
      reread: b.cycleNo >= 2,
      title,
      fontPx: title === null ? 0 : (fontPx ?? 0),
    };
  });

  const more: MoreBadge | null =
    fit.hidden > 0
      ? {
          x: area.x + fit.visible * step,
          w: MORE_BADGE_WIDTH * S,
          y: floor - 2 * S,
          text: `+${fit.hidden}`,
          fontPx: Math.round(10 * S),
        }
      : null;

  const thickness = lyingThickness(src.reading.length) * S;
  const stackX = area.x + area.w - (lengths.length > 0 ? Math.max(...lengths) : 0) * S;
  const lying: LyingBox[] = src.reading.map((b, i) => ({
    x: stackX,
    y: floor - (i + 1) * thickness,
    w: lengths[i] * S,
    h: thickness,
    colorIndex: spineColorIndex(b.color),
  }));

  let prop: ShelfBox["prop"] = null;
  if (src.key !== "someday" && src.books.length === 0 && src.reading.length === 0) {
    const kind = propKind(src.key);
    const size = PROP_SIZE[kind];
    const w = size.w * S;
    const h = size.h * S;
    const x =
      kind === "plant" ? area.x + 24 * S : kind === "bookend" ? area.x + area.w * 0.55 : area.x + area.w - w - 24 * S;
    prop = { kind, box: { x, y: floor - h, w, h } };
  }

  return { key: src.key, label, row, body, area, board, spines, more, lying, prop };
}

/**
 * 공유 이미지 배치.
 * - 9:16: 1~12월 + 달 모름을 한 열 13줄
 * - 1:1: 1~6월 왼쪽 열, 7~12월 오른쪽 열, 달 모름은 맨 아래 전체 너비 한 줄
 * 달 모름 선반은 책이 없으면 생략한다. 지금 읽는 책은 12월 선반 끝에 눕힌다.
 */
export function layoutShareImage(data: ShareInput, ratio: ShareRatio, measure: Measure): ShareLayout {
  const g = GRID[ratio];
  const { width, height } = CANVAS_SIZE[ratio];
  const contentW = width - 2 * g.padX;

  const sources: ShelfSource[] = data.months.map(({ month, books }) => ({
    key: month,
    books,
    reading: month === 12 ? data.reading : [],
  }));

  const shelves: ShelfBox[] = [];
  if (g.columns === 1) {
    sources.forEach((src, i) => shelves.push(layoutShelf(src, g, g.padX, contentW, g.shelvesTop + i * g.pitch, measure)));
  } else {
    const colW = (contentW - g.colGap) / 2;
    const half = Math.ceil(sources.length / 2);
    sources.forEach((src, i) => {
      const col = i < half ? 0 : 1;
      const rowIndex = col === 0 ? i : i - half;
      shelves.push(
        layoutShelf(src, g, g.padX + col * (colW + g.colGap), colW, g.shelvesTop + rowIndex * g.pitch, measure),
      );
    });
  }

  if (data.someday.length > 0) {
    const rows = g.columns === 1 ? sources.length : Math.ceil(sources.length / 2);
    shelves.push(
      layoutShelf(
        { key: "someday", books: data.someday, reading: [] },
        g,
        g.padX,
        contentW,
        g.shelvesTop + rows * g.pitch,
        measure,
      ),
    );
  }

  const summary = summaryText(data);
  return {
    ratio,
    width,
    height,
    scale: g.scale,
    title: { text: `나의 ${data.year} 책장`, ...g.title },
    summary: summary === null ? null : { text: summary, ...g.summary },
    shelves,
    watermark: { text: "독서잉", ...g.watermark },
    attribution: { text: data.attribution.text, ...g.attribution },
  };
}
