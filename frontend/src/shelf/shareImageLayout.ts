/**
 * 공유 이미지 배치 계산 (#54, #104, #141, #161, 기획서 4.8). 좌표·크기·문구만 계산하고 DOM·canvas는 쓰지 않는다.
 * 그리기는 shareImageDraw.ts가 이 결과를 그대로 칠한다. 확인 스크립트(Node)에서도 import한다.
 *
 * 인스타 스토리(9:16) 전용. 올해 책장 화면처럼 한 달이 한 칸이고, 책은 모두 같은 높이로 세운다.
 * - 예스24 책등 이미지를 불러온 책은 그 비율대로, 없는 책은 색 책에 제목을 세로로 쓴다 (#161)
 * - 색 책의 제목 글자는 하한 아래로 줄이지 않는다. 책이 많으면 다음 줄 → 다음 장으로 잇는다 ("+N" 없음)
 * - 책이 적으면 두 줄로 크게 그려 책장을 채운다
 * - 1~12월 다음에 달을 모르는 책을 "언젠가" 칸으로 그린다 (숫자와 그림의 권수가 같다)
 * - 책이 없는 달은 그 달의 띠 동물이 지키고, 지금 읽는 책은 12월에 책갈피를 꽂아 둔다
 * - 스토리 화면에서 가려지는 위·아래(SAFE_TOP·SAFE_BOTTOM)에는 아무것도 두지 않는다
 */
import type { YearShelf } from "../api/yearShelf.ts";
import { PUBLISHER } from "./colorSpine.ts";
import { cellDepth, packCase, type BookGroup, type CaseCell, type Depth } from "./bookCase.ts";
import { fitDecor, YEAR_DECOR, zodiacOf, type DecorKind } from "./decor.ts";
import { yearStats, type StatsInput } from "./yearShelf.ts";

export const CANVAS_SIZE = { width: 1080, height: 1920 };
/** 인스타 스토리에서 프로필·답장 칸에 가려지는 높이(px) */
export const SAFE_TOP = 250;
export const SAFE_BOTTOM = 300;

/** 색 책 제목 글자 크기(px)의 하한. 책 폭을 실제 책등에 맞추느라 26에서 낮췄다 (#161) */
export const TITLE_MIN = 18;

/** 글꼴 역할. title = --font-title, body = --font-body, logo = --font-logo */
export type FontRole = "title" | "body" | "logo";

/** 글자 폭 측정 (브라우저: ctx.measureText, 확인 스크립트: 가짜 함수) */
export type Measure = (text: string, fontPx: number, font: FontRole, weight: number) => number;

/** 그리기에 필요한 연간 책장 응답 필드 (useYearShelf 응답을 그대로 넘긴다) */
export type ShareInput = Pick<YearShelf, "year" | "months" | "someday" | "reading" | "summary" | "attribution"> & {
  /** 지난 해 책장이면 "올해"라고 쓰지 않는다 (#119) */
  pastYear?: boolean;
};

export type Rect = { x: number; y: number; w: number; h: number };

export type TextBox = {
  text: string;
  x: number;
  /** 글자 기준선 */
  y: number;
  fontPx: number;
  align: "left" | "center" | "right";
  font: FontRole;
  weight: number;
};

/** 색 책의 세로 제목: 글자가 놓이는 자리와 글자들. 줄은 오른쪽에서 왼쪽으로 */
export type TitleLabel = {
  box: Rect;
  fontPx: number;
  /** 글자 하나씩. x는 글자 가운데, y는 글자 칸의 가운데. rotate면 옆으로 눕혀 쓴다 (…, 괄호) */
  chars: { char: string; x: number; y: number; rotate: boolean }[];
};

export type BookBox = Rect & {
  userBookId: number;
  /** 책 색 토큰 번호 1~6 (--spine-N) */
  colorIndex: number;
  /** 2회독 이상: 위쪽 금색 띠 */
  reread: boolean;
  /** 지금 읽는 책의 책갈피. 다 읽은 책이면 null */
  bookmark: Rect | null;
  /** 그릴 책등 이미지 주소. null이면 색 책 */
  spineUrl: string | null;
  /** 색 책의 제목. 책등 이미지가 있거나 제목을 모르면 null */
  title: TitleLabel | null;
};

/** 불러온 책등 이미지의 크기 (주소 → 원본 px). 여기 없는 책은 색 책으로 그린다 */
export type SpineSizes = ReadonlyMap<string, { width: number; height: number }>;

export type ShelfKey = number | "someday";

/** 캐릭터·소품 그림 */
export type DecorBox = { kind: DecorKind; rect: Rect };

/** 책장 한 칸. 한 달이 줄을 넘어가면 칸이 여러 개로 나뉜다 */
export type ShelfBox = {
  key: ShelfKey;
  /** 앞 줄에서 이어진 칸 */
  continued: boolean;
  body: Rect;
  depth: Depth;
  label: TextBox;
  books: BookBox[];
  /** 책이 없는 달을 지키는 띠 동물 */
  keeper: DecorBox | null;
};

/** 줄의 남는 자리에 두는 소품 칸 */
export type DecorCell = { body: Rect; depth: Depth; decor: DecorBox };

export type StatBox = { label: TextBox; value: TextBox };

export type SharePage = {
  /** 로고: 책 아이콘(32×32 viewBox를 icon 크기로) + "독서잉" */
  logo: { icon: Rect; text: TextBox };
  /** 첫 장: 큰 연도 + 닉네임 두 줄 + 숫자 2개. 둘째 장부터 null */
  head: { year: TextBox; owner: [TextBox, TextBox]; stats: [StatBox, StatBox] } | null;
  /** 로고 오른쪽. 첫 장은 "1/3", 둘째 장부터 "책벌레의 2026 책장 2/3". 한 장뿐이면 null */
  pageLabel: TextBox | null;
  frame: Rect;
  shelves: ShelfBox[];
  decors: DecorCell[];
  /** 칸 없는 디자인에서 줄·소품 칸 아래에 그리는 긴 선반 */
  planks: Rect[];
  footer: TextBox;
  attribution: TextBox;
};

export type ShareLayout = {
  /** 데이터 문구: "책벌레의 2026 책장", 닉네임이 없으면 "나의 2026 책장" (닉네임은 자르지 않는다) */
  titleText: string;
  pages: SharePage[];
};

/** 공유 이미지 출처 표기 (작게, 고정 문구) */
export const SHARE_ATTRIBUTION = "도서 정보: 예스24";

const PAD_X = 48;
const CONTENT_W = CANVAS_SIZE.width - 2 * PAD_X;
const CONTENT_RIGHT = CANVAS_SIZE.width - PAD_X;
const LOGO_TOP = SAFE_TOP + 10;
const LOGO_ICON = 48;
const LOGO_BASELINE = LOGO_TOP + 39;
const FOOTER_BASELINE = CANVAS_SIZE.height - SAFE_BOTTOM - 14;
const FRAME_BOTTOM = FOOTER_BASELINE - 42;
/** 책장 틀 윗선: 첫 장은 큰 머리말 아래, 둘째 장부터는 로고 바로 아래 */
const FRAME_TOP_FIRST = 552;
const FRAME_TOP_REST = 330;

/** 틀 두께, 칸 아래 달 이름 줄 높이 */
const FRAME = 14;
const LABEL_H = 46;
/** 화면(px)에서 계산한 칸 깊이를 이미지 크기로 키우는 배율 */
const DEPTH_SCALE = 2.6;
/** 책 아래(칸 바닥)와 위(천장)에 비워 두는 높이 */
const FLOOR_GAP = 10;
const HEADROOM = 24;
const LABEL_PX = 27;

/** 첫 장·둘째 장부터의 줄 수. 여러 장이면 모든 장의 책 크기가 같다 */
const ROWS_FIRST = 3;
const ROWS_REST = 4;
/** 한 장에 들어갈 때 먼저 시도하는 [줄 수, 배율]. 앞의 것일수록 책이 크다 */
const SINGLE_PAGE: [number, number][] = [[2, 1.5], [2, 1.3], [2, 1.15], [2, 1], [3, 1.2], [3, 1.1], [3, 1]];

/** 색 토큰 키("spine-3") → 번호 3. 모르는 값이면 1 (spineColorVar와 같은 규칙) */
export function spineColorIndex(key: string): number {
  const n = Number(/^spine-(\d)$/.exec(key)?.[1]);
  return n >= 1 && n <= 6 ? n : 1;
}

/** 저장 파일 이름. 한 장이면 번호를 붙이지 않는다. 예: 독서잉-2026-책장-2.png */
export function shareFileName(year: number, page: number, total: number): string {
  return total === 1 ? `독서잉-${year}-책장.png` : `독서잉-${year}-책장-${page}.png`;
}

/** 글자 상자 (기준선 위로 글자 크기, 아래로 1/4). 확인 스크립트의 경계·겹침 검사에 쓴다 */
export function textBounds(box: TextBox, measure: Measure): Rect {
  const w = measure(box.text, box.fontPx, box.font, box.weight);
  const x = box.align === "left" ? box.x : box.align === "center" ? box.x - w / 2 : box.x - w;
  return { x, y: box.y - box.fontPx, w, h: box.fontPx * 1.25 };
}

/** 앞에서부터 n글자(코드 포인트) + "…" + suffix 가운데 들어가는 가장 긴 것. 없으면 null */
function truncateToFit(chars: string[], suffix: string, fits: (text: string) => boolean): string | null {
  for (let n = chars.length - 1; n >= 1; n--) {
    const cut = `${chars.slice(0, n).join("").trimEnd()}…${suffix}`;
    if (fits(cut)) return cut;
  }
  return null;
}

/**
 * "[닉네임]의" (--font-title 400). 길면 닉네임을 코드 포인트 단위로 잘라 "…의".
 * 닉네임이 없거나(공백 포함), 한 글자 + "…의"도 안 들어가면 "나의".
 */
export function fitOwnerLine(nickname: string | null | undefined, maxW: number, fontPx: number, measure: Measure): string {
  const nick = nickname?.trim() ?? "";
  if (nick === "") return "나의";
  const fits = (t: string) => measure(t, fontPx, "title", 400) <= maxW;
  const full = `${nick}의`;
  return fits(full) ? full : (truncateToFit(Array.from(nick), "의", fits) ?? "나의");
}

/** 숫자 2개 문구 (#58 yearStats 재사용). 달을 아는 완독이 없으면 "-" */
export function shareStats(summary: StatsInput): { total: string; mostRead: string } {
  const s = yearStats(summary);
  return s.empty ? { total: "0권", mostRead: "-" } : { total: s.total, mostRead: s.mostRead ?? "-" };
}

/** 숫자 값(--font-title 400)을 maxW 안에 맞춘다. minPx까지 줄이고, 그래도 넘치면 "…" (동률 달이 많을 때) */
export function fitStatValue(
  text: string,
  maxW: number,
  maxPx: number,
  minPx: number,
  measure: Measure,
): { text: string; fontPx: number } {
  for (let px = maxPx; px >= minPx; px--) {
    if (measure(text, px, "title", 400) <= maxW) return { text, fontPx: px };
  }
  const cut = truncateToFit(Array.from(text), "", (t) => measure(t, minPx, "title", 400) <= maxW);
  return { text: cut ?? "…", fontPx: minPx };
}

// ---- 책 한 권 ----

type Book = ShareInput["reading"][number] & { isReading: boolean };

/** 색 책의 폭 = 높이 × 이 값. 실제 책등(대략 0.06~0.19) 사이에 꽂아도 두꺼워 보이지 않게 한다 */
const COLOR_SPINE_RATIO = 0.135;
/** 색 책의 폭에서 가장 큰 제목 글자가 차지하는 비율 */
const TITLE_PER_WIDTH = 0.86;
/** 색 책의 제목 위 여백, 출판사 자리와의 간격 */
const TITLE_TOP = 18;
const TITLE_GAP = 8;
/** 책갈피: 책 위로 나온 높이와 전체 크기. 색 책의 제목은 책갈피 아래에서 시작한다 */
const BOOKMARK = { up: 14, w: 13, h: 58 };
const titleTop = (book: Book) => (book.isReading ? BOOKMARK.h - BOOKMARK.up + TITLE_GAP : TITLE_TOP);

/** 세로로 쓸 때 옆으로 눕히는 글자 (말줄임표, 줄표, 괄호) */
const ROTATED = /[…\-–—~()[\]{}<>:;]/;
/** 빈칸은 글자 한 자의 0.4 높이만 차지한다 */
const advance = (char: string, fontPx: number) => (char === " " ? fontPx * 0.4 : fontPx * 0.98);

/** 제목을 세로 줄로 나눈다 (최대 두 줄). 다 못 쓰면 마지막에 "…" */
export function titleColumns(title: string, room: number, fontPx: number, maxColumns: number): string[][] {
  const chars = Array.from(title);
  const columns: string[][] = [];
  let i = 0;
  while (i < chars.length && columns.length < maxColumns) {
    while (chars[i] === " ") i++;
    const column: string[] = [];
    let used = 0;
    while (i < chars.length && used + advance(chars[i], fontPx) <= room) {
      used += advance(chars[i], fontPx);
      column.push(chars[i++]);
    }
    if (column.length === 0) break;
    columns.push(column);
  }
  if (i < chars.length && columns.length > 0) {
    const last = columns[columns.length - 1];
    const height = () => last.reduce((sum, c) => sum + advance(c, fontPx), 0);
    while (last.length > 0 && (last.at(-1) === " " || height() + advance("…", fontPx) > room)) last.pop();
    last.push("…");
  }
  return columns;
}

type Size = { scale: number; bookHeight: number; spines: SpineSizes };

function measureBook(book: Book, size: Size) {
  const height = Math.round(size.bookHeight);
  const spine = book.spineUrl === null ? undefined : size.spines.get(book.spineUrl);
  if (spine) return { height, fontPx: 0, columns: [], width: Math.max(1, Math.round((spine.width / spine.height) * height)), spineUrl: book.spineUrl };
  const width = Math.round(height * COLOR_SPINE_RATIO);
  const text = book.title?.trim() ?? "";
  const room = height * (1 - PUBLISHER) - titleTop(book) - TITLE_GAP;
  // 한 줄에 다 들어가는 가장 큰 글자. 하한까지 줄여도 넘치면 말줄임
  const length = Array.from(text).reduce((sum, c) => sum + advance(c, 1), 0);
  const fontPx = Math.max(TITLE_MIN, Math.min(Math.floor(width * TITLE_PER_WIDTH), Math.floor(room / length)));
  const columns = text === "" ? [] : titleColumns(text, room, fontPx, 1);
  return { height, fontPx, columns, width, spineUrl: null };
}

function layoutBook(book: Book, x: number, floor: number, size: Size): BookBox {
  const { height, fontPx, columns, width, spineUrl } = measureBook(book, size);
  const y = floor - height;
  let title: TitleLabel | null = null;
  if (columns.length > 0) {
    const columnHeight = (c: string[]) => c.reduce((sum, ch) => sum + advance(ch, fontPx), 0);
    const box = { x, y: y + titleTop(book), w: width, h: Math.max(...columns.map(columnHeight)) };
    const step = fontPx * 1.08;
    const chars = columns.flatMap((column, c) => {
      const cx = box.x + box.w / 2 + ((columns.length - 1) / 2 - c) * step;
      let cy = box.y;
      return column.map((char) => {
        const h = advance(char, fontPx);
        const at = { char, x: cx, y: cy + h / 2, rotate: ROTATED.test(char) };
        cy += h;
        return at;
      });
    });
    title = { box, fontPx, chars: chars.filter((c) => c.char !== " ") };
  }
  return {
    x,
    y,
    w: width,
    h: height,
    userBookId: book.userBookId,
    colorIndex: spineColorIndex(book.color),
    reread: book.cycleNo >= 2,
    bookmark: book.isReading ? { x: x + Math.max((width - BOOKMARK.w) / 2, width - 20), y: y - BOOKMARK.up, w: BOOKMARK.w, h: BOOKMARK.h } : null,
    spineUrl,
    title,
  };
}

// ---- 줄·장 나누기 ----

type Row = CaseCell<ShelfKey, Book>[];
type Plan = { pages: { rows: Row[]; rowHeight: number }[]; size: Size };

/** 줄 수에 맞춘 칸 높이 (달 이름 줄 제외) */
const cellHeight = (top: number, rows: number) => (FRAME_BOTTOM - top - FRAME) / rows - LABEL_H;
const bookHeightIn = (cell: number) => cell - FLOOR_GAP - HEADROOM;

function pack(groups: BookGroup<ShelfKey, Book>[], size: Size): Row[] {
  return packCase(groups, (b) => measureBook(b, size).width, {
    width: CONTENT_W,
    gap: FRAME,
    pad: 44 * size.scale,
    itemGap: 3,
    minCell: 108 * size.scale,
    emptyCell: 150,
    minDecor: 130,
  });
}

/** 한 장에 들어가면 가장 크게, 안 들어가면 첫 장 3줄 + 다음 장부터 4줄 */
function planPages(groups: BookGroup<ShelfKey, Book>[], spines: SpineSizes): Plan {
  for (const [count, scale] of SINGLE_PAGE) {
    const rowHeight = cellHeight(FRAME_TOP_FIRST, count);
    const size = { scale, bookHeight: bookHeightIn(rowHeight), spines };
    const rows = pack(groups, size);
    if (rows.length <= count) return { pages: [{ rows, rowHeight }], size };
  }
  const size = { scale: 1, bookHeight: bookHeightIn(cellHeight(FRAME_TOP_REST, ROWS_REST)), spines };
  const rows = pack(groups, size);
  const pages = [{ rows: rows.slice(0, ROWS_FIRST), rowHeight: cellHeight(FRAME_TOP_FIRST, ROWS_FIRST) }];
  for (let i = ROWS_FIRST; i < rows.length; i += ROWS_REST) {
    pages.push({ rows: rows.slice(i, i + ROWS_REST), rowHeight: cellHeight(FRAME_TOP_REST, ROWS_REST) });
  }
  return { pages, size };
}

// ---- 좌표 ----

const scaled = (d: Depth): Depth => ({
  top: d.top * DEPTH_SCALE,
  right: d.right * DEPTH_SCALE,
  bottom: d.bottom * DEPTH_SCALE,
  left: d.left * DEPTH_SCALE,
});

/** 칸 바닥에 세운 그림 */
function standDecor(kind: DecorKind, body: Rect, maxW: number, maxH: number): DecorBox {
  const { width, height } = fitDecor(kind, maxW, maxH, 3);
  return { kind, rect: { x: body.x + (body.w - width) / 2, y: body.y + body.h - FLOOR_GAP - height, w: width, h: height } };
}

function layoutShelf(cell: Extract<Row[number], { kind: "books" }>, body: Rect, depth: Depth, size: Size, measure: Measure): ShelfBox {
  const name = cell.key === "someday" ? "언젠가" : `${cell.key}월`;
  const longName = `${name} 이어서`;
  const used = cell.items.reduce((sum, b) => sum + measureBook(b, size).width + 3, -3);
  let x = body.x + (body.w - used) / 2;
  const books = cell.items.map((b) => {
    const box = layoutBook(b, x, body.y + body.h - FLOOR_GAP, size);
    x += box.w + 3;
    return box;
  });
  return {
    key: cell.key,
    continued: cell.continued,
    body,
    depth,
    label: {
      text: cell.continued && measure(longName, LABEL_PX, "title", 400) <= body.w ? longName : name,
      x: body.x + body.w / 2,
      y: body.y + body.h + 33,
      fontPx: LABEL_PX,
      align: "center",
      font: "title",
      weight: 400,
    },
    books,
    keeper: cell.key !== "someday" && books.length === 0 ? standDecor(zodiacOf(cell.key), body, body.w - 24, 210) : null,
  };
}

/** 소품 칸: 위아래 두 칸으로 나누고, 아주 넓으면 옆으로도 나눈다 */
function layoutDecor(body: Rect, depth: Depth, nextKind: () => DecorKind): DecorCell[] {
  const columns = Math.max(1, Math.min(3, Math.round(body.w / 260)));
  const w = (body.w - (columns - 1) * FRAME) / columns;
  return Array.from({ length: columns }, (_, c) => {
    const top = Math.round((body.h - FRAME) * (c % 2 === 0 ? 0.55 : 0.43));
    return [
      { y: body.y, h: top },
      { y: body.y + top + FRAME, h: body.h - FRAME - top },
    ].map(({ y, h }) => {
      const box = { x: body.x + c * (w + FRAME), y, w, h };
      return { body: box, depth, decor: standDecor(nextKind(), box, w - 36, h - 38) };
    });
  }).flat();
}

/** 공유 이미지 배치. nickname이 없으면(실패 포함) "나의 2026 책장". spines에 없는 책은 색 책 */
export function layoutShareImage(
  data: ShareInput,
  measure: Measure,
  nickname?: string | null,
  spines: SpineSizes = new Map(),
): ShareLayout {
  const groups: BookGroup<ShelfKey, Book>[] = data.months.map(({ month, books }) => ({
    key: month,
    items: [
      ...books.map((b): Book => ({ ...b, isReading: false })),
      ...(month === 12 ? data.reading.map((b): Book => ({ ...b, isReading: true })) : []),
    ],
  }));
  if (data.someday.length > 0) groups.push({ key: "someday", items: data.someday.map((b): Book => ({ ...b, isReading: false })) });
  const { pages, size } = planPages(groups, spines);
  let decorIndex = 0;
  const nextKind = () => YEAR_DECOR[decorIndex++ % YEAR_DECOR.length];

  const text = (value: string, x: number, y: number, fontPx: number, font: FontRole, align: TextBox["align"] = "left"): TextBox => ({
    text: value,
    x,
    y,
    fontPx,
    align,
    font,
    weight: font === "body" ? 500 : 400,
  });
  const logoText = text("독서잉", PAD_X + LOGO_ICON + 14, LOGO_BASELINE, 42, "logo");
  const logoRight = logoText.x + measure(logoText.text, logoText.fontPx, logoText.font, logoText.weight);

  const layoutHead = (): NonNullable<SharePage["head"]> => {
    const year = text(String(data.year), PAD_X, 446, 128, "title");
    const ownerX = PAD_X + measure(year.text, year.fontPx, year.font, year.weight) + 24;
    const owner = fitOwnerLine(nickname, CONTENT_RIGHT - ownerX, 48, measure);
    const s = shareStats(data.summary);
    const stat = (name: string, value: string, x: number, maxRight: number): StatBox => {
      const label = text(name, x, 520, 28, "body");
      const valueX = x + measure(name, 28, "body", 500) + 12;
      const fitted = fitStatValue(value, maxRight - valueX, 40, 24, measure);
      return { label, value: text(fitted.text, valueX, 520, fitted.fontPx, "title") };
    };
    const total = stat(data.pastYear ? "꽂은 책" : "올해 꽂은 책", s.total, PAD_X, PAD_X + CONTENT_W / 2);
    const totalRight = total.value.x + measure(total.value.text, total.value.fontPx, "title", 400);
    return {
      year,
      owner: [text(owner, ownerX, 384, 48, "title"), text("책장", ownerX, 446, 48, "title")],
      stats: [total, stat("가장 많이 읽은 달", s.mostRead, totalRight + 40, CONTENT_RIGHT)],
    };
  };

  const pageLabel = (index: number): TextBox | null => {
    if (pages.length === 1) return null;
    const number = `${index + 1}/${pages.length}`;
    if (index === 0) return text(number, CONTENT_RIGHT, LOGO_BASELINE, 34, "title", "right");
    const tail = ` ${data.year} 책장 ${number}`;
    const owner = fitOwnerLine(nickname, CONTENT_RIGHT - logoRight - 24 - measure(tail, 34, "title", 400), 34, measure);
    return text(owner + tail, CONTENT_RIGHT, LOGO_BASELINE, 34, "title", "right");
  };

  const nick = nickname?.trim() ?? "";
  return {
    titleText: `${nick === "" ? "나" : nick}의 ${data.year} 책장`,
    pages: pages.map(({ rows, rowHeight }, index): SharePage => {
      const top = index === 0 ? FRAME_TOP_FIRST : FRAME_TOP_REST;
      const shelves: ShelfBox[] = [];
      const decors: DecorCell[] = [];
      const planks: Rect[] = [];
      rows.forEach((row, r) => {
        let x = PAD_X + FRAME;
        const floor = top + FRAME + r * (rowHeight + LABEL_H) + rowHeight;
        planks.push({ x: PAD_X, y: floor, w: CONTENT_W, h: LABEL_H });
        for (const cell of row) {
          const body = { x, y: top + FRAME + r * (rowHeight + LABEL_H), w: cell.width, h: rowHeight };
          const depth = scaled(cellDepth((x + cell.width / 2 - PAD_X) / CONTENT_W, (r + 0.5) / rows.length));
          if (cell.kind === "decor") {
            const cells = layoutDecor(body, depth, nextKind);
            decors.push(...cells);
            for (const { body: b } of cells) if (b.y + b.h < floor - 1) planks.push({ x: b.x, y: b.y + b.h, w: b.w, h: FRAME });
          } else shelves.push(layoutShelf(cell, body, depth, size, measure));
          x += cell.width + FRAME;
        }
      });
      // 마지막 장에 책이 적으면 틀을 내용 높이에 맞추고 하단 문구도 따라 올린다 (빈 틀이 크게 남지 않게)
      const bottom = top + FRAME + rows.length * (rowHeight + LABEL_H);
      const footerY = bottom + FOOTER_BASELINE - FRAME_BOTTOM;
      return {
        logo: { icon: { x: PAD_X, y: LOGO_TOP, w: LOGO_ICON, h: LOGO_ICON }, text: logoText },
        head: index === 0 ? layoutHead() : null,
        pageLabel: pageLabel(index),
        frame: { x: PAD_X, y: top, w: CONTENT_W, h: bottom - top },
        shelves,
        decors,
        planks,
        footer: text(`독서잉에서 나만의 ${data.year} 책장`, PAD_X, footerY, 26, "body"),
        attribution: text(SHARE_ATTRIBUTION, CONTENT_RIGHT, footerY, 26, "body", "right"),
      };
    }),
  };
}
