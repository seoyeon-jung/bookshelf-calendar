/**
 * 공유 이미지 배치 계산 (#54, #104, 기획서 4.8). 좌표·크기·문구만 계산하고 DOM·canvas는 쓰지 않는다.
 * 그리기는 shareImageDraw.ts가 이 결과를 그대로 칠한다. 확인 스크립트(Node)에서도 import한다.
 *
 * 인스타 스토리(9:16) 전용. 책을 한 권씩 눕히고 제목을 가로로 쓴다.
 * - 책 두께·제목 글자는 하한 아래로 줄이지 않는다. 넘치면 다음 열 → 다음 장으로 잇고, 끊긴 달은 "8월 이어서"
 * - 1~12월 다음에 달을 모르는 책을 "언젠가" 칸으로 그린다 (숫자와 그림의 권수가 같다)
 * - 지금 읽는 책은 12월 더미 맨 위에 책갈피를 꽂아 둔다 (올해 책장 화면과 같다)
 * - 스토리 화면에서 가려지는 위·아래(SAFE_TOP·SAFE_BOTTOM)에는 아무것도 두지 않는다
 */
import type { YearShelf } from "../api/yearShelf.ts";
import { lyingLength, yearStats, type StatsInput } from "./yearShelf.ts";

export const CANVAS_SIZE = { width: 1080, height: 1920 };
/** 인스타 스토리에서 프로필·답장 칸에 가려지는 높이(px) */
export const SAFE_TOP = 250;
export const SAFE_BOTTOM = 300;

/** 눕힌 책 두께와 제목 글자 크기(px)의 하한·상한. 장 수가 늘지 않는 한 두껍게 그린다 */
export const BOOK_MIN = 33;
export const BOOK_MAX = 39;
export const TITLE_MIN = 22;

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

export type BookBox = Rect & {
  userBookId: number;
  /** 책 색 토큰 번호 1~6 (--spine-N) */
  colorIndex: number;
  /** 2회독 이상: 왼쪽 금색 띠 */
  reread: boolean;
  /** 지금 읽는 책의 책갈피. 다 읽은 책이면 null */
  bookmark: Rect | null;
  /** 가로 제목. 제목을 모르면 null (색만) */
  title: TextBox | null;
};

export type ShelfKey = number | "someday";

/** 책장 한 칸. 한 달이 열을 넘어가면 칸이 여러 개로 나뉜다 */
export type ShelfBox = {
  key: ShelfKey;
  /** 앞 열에서 이어진 칸 ("8월 이어서") */
  continued: boolean;
  /** 뒤판 + 받침 */
  row: Rect;
  body: Rect;
  board: Rect;
  label: TextBox;
  /** 그 달에 다 읽은 권수 ("3권"). 이어진 칸이거나 0권이면 null */
  count: TextBox | null;
  /** 위에서 아래 순서 */
  books: BookBox[];
  /** 책이 없는 달의 새싹 */
  sprout: Rect | null;
};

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

const PAD_X = 66;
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
const FRAME_PAD = 20;
const COL_GAP = 20;
const COL_W = (CONTENT_W - 2 * FRAME_PAD - COL_GAP) / 2;

/** 칸: 달 이름 줄 높이, 받침 높이, 칸 사이 간격, 안쪽 좌우 여백, 책 사이 틈 */
const LABEL_H = 42;
const BOARD_H = 8;
const SHELF_GAP = 10;
const SHELF_PAD = 10;
const BOOK_GAP = 3;
/** 여러 장일 때 남는 높이를 칸마다 나눠 주는 최대값. 한 장이면 책장을 꽉 채운다 */
const MAX_STRETCH = 40;
/** 이보다 적은 권수로는 달을 끊지 않는다 */
const MIN_SPLIT = 2;
/** 이 권수까지는 1권만 넘어갈 때 달을 통째로 옮긴다 */
const SMALL_MONTH = 6;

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

/** 책 제목(--font-body 700)을 maxW 안에 맞춘다. 길면 "…". 제목이 없거나 한 글자도 안 들어가면 null */
export function fitTitle(title: string | null, maxW: number, fontPx: number, measure: Measure): string | null {
  const text = title?.trim() ?? "";
  if (text === "") return null;
  const fits = (t: string) => measure(t, fontPx, "body", 700) <= maxW;
  return fits(text) ? text : truncateToFit(Array.from(text), "", fits);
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

// ---- 열·장 나누기 ----

type Book = ShareInput["reading"][number] & { isReading: boolean };
/** 칸에 넣을 책 묶음. 한 달을 끊으면 뒤쪽이 continued가 된다 */
type Part = { key: ShelfKey; finished: number; continued: boolean; books: Book[] };
type Page = [Part[], Part[]];

const partHeight = (count: number, thickness: number) => LABEL_H + count * (thickness + BOOK_GAP) + BOARD_H;

function columnHeight(parts: Part[], thickness: number): number {
  return parts.reduce((sum, p) => sum + partHeight(p.books.length, thickness), 0) + SHELF_GAP * Math.max(0, parts.length - 1);
}

const innerHeight = (pageIndex: number) =>
  FRAME_BOTTOM - (pageIndex === 0 ? FRAME_TOP_FIRST : FRAME_TOP_REST) - 2 * FRAME_PAD;

/** 달 순서대로 한 열을 채우고 남은 묶음을 돌려준다 */
function fillColumn(queue: Part[], height: number, thickness: number): { column: Part[]; rest: Part[] } {
  const column: Part[] = [];
  const rest = [...queue];
  while (rest.length > 0) {
    const part = rest[0];
    const n = part.books.length;
    const room = height - columnHeight(column, thickness) - (column.length > 0 ? SHELF_GAP : 0);
    if (partHeight(n, thickness) <= room) {
      column.push(part);
      rest.shift();
      continue;
    }
    const fit = Math.floor((room - partHeight(0, thickness)) / (thickness + BOOK_GAP));
    const moveWhole = column.length > 0 && n <= SMALL_MONTH && n - fit < MIN_SPLIT;
    // 양쪽에 두 권 이상 남게 끊는다
    const take = Math.min(fit, n - MIN_SPLIT);
    if (!moveWhole && take >= MIN_SPLIT) {
      column.push({ ...part, books: part.books.slice(0, take) });
      rest[0] = { ...part, continued: true, books: part.books.slice(take) };
    }
    break;
  }
  return { column, rest };
}

function fillPage(queue: Part[], height: number, thickness: number): { page: Page; rest: Part[] } {
  const left = fillColumn(queue, height, thickness);
  const right = fillColumn(left.rest, height, thickness);
  return { page: [left.column, right.column], rest: right.rest };
}

/** 마지막 장은 왼쪽 열만 차지 않게 두 열의 높이를 맞춘다. 달이 더 끊기면 맞추지 않는다 */
function balance(queue: Part[], page: Page, height: number, thickness: number): Page {
  const parts = page[0].length + page[1].length;
  for (let h = partHeight(1, thickness); h < height; h += thickness + BOOK_GAP) {
    const tried = fillPage(queue, h, thickness);
    if (tried.rest.length === 0 && tried.page[0].length + tried.page[1].length <= parts) return tried.page;
  }
  return page;
}

function flowPages(parts: Part[], thickness: number): Page[] {
  const pages: Page[] = [];
  let queue = parts;
  while (queue.length > 0) {
    const height = innerHeight(pages.length);
    const { page, rest } = fillPage(queue, height, thickness);
    pages.push(rest.length === 0 ? balance(queue, page, height, thickness) : page);
    queue = rest;
  }
  return pages;
}

/** 장 수가 가장 적은 배치 중 책이 가장 두꺼운 것. 한 장에 들어가면 1~6월 | 7~12월·언젠가로 나눈다 */
function paginate(parts: Part[]): { pages: Page[]; thickness: number; halves: boolean } {
  const half: Page = [parts.slice(0, 6), parts.slice(6)];
  for (let t = BOOK_MAX; t >= BOOK_MIN; t--) {
    if (half.every((column) => columnHeight(column, t) <= innerHeight(0))) return { pages: [half], thickness: t, halves: true };
  }
  const fewest = flowPages(parts, BOOK_MIN).length;
  for (let t = BOOK_MAX; t > BOOK_MIN; t--) {
    const pages = flowPages(parts, t);
    if (pages.length === fewest) return { pages, thickness: t, halves: false };
  }
  return { pages: flowPages(parts, BOOK_MIN), thickness: BOOK_MIN, halves: false };
}

// ---- 좌표 ----

function layoutBook(book: Book, x: number, y: number, maxW: number, thickness: number, measure: Measure): BookBox {
  const w = (maxW * lyingLength(book.heightLevel)) / 100;
  const fontPx = TITLE_MIN + Math.floor((thickness - BOOK_MIN) / 2);
  const bookmark = book.isReading ? { x: x + w - 30, y, w: 14, h: thickness } : null;
  const titleX = x + 20;
  const text = fitTitle(book.title, (bookmark ? bookmark.x - 8 : x + w - 12) - titleX, fontPx, measure);
  return {
    x,
    y,
    w,
    h: thickness,
    userBookId: book.userBookId,
    colorIndex: spineColorIndex(book.color),
    reread: book.cycleNo >= 2,
    bookmark,
    title:
      text === null
        ? null
        : { text, x: titleX, y: y + thickness / 2 + fontPx * 0.36, fontPx, align: "left", font: "body", weight: 700 },
  };
}

function layoutShelf(part: Part, x: number, y: number, h: number, thickness: number, measure: Measure): ShelfBox {
  const floor = y + h - BOARD_H;
  const pitch = thickness + BOOK_GAP;
  const n = part.books.length;
  const name = part.key === "someday" ? "언젠가" : `${part.key}월`;
  const label: TextBox = {
    text: part.continued ? `${name} 이어서` : name,
    x: x + SHELF_PAD + 2,
    y: y + 31,
    fontPx: 28,
    align: "left",
    font: "title",
    weight: 400,
  };
  const labelRight = label.x + measure(label.text, label.fontPx, label.font, label.weight);
  return {
    key: part.key,
    continued: part.continued,
    row: { x, y, w: COL_W, h },
    body: { x, y, w: COL_W, h: h - BOARD_H },
    board: { x, y: floor, w: COL_W, h: BOARD_H },
    label,
    count:
      part.continued || part.finished === 0
        ? null
        : { text: `${part.finished}권`, x: labelRight + 10, y: label.y, fontPx: 22, align: "left", font: "body", weight: 500 },
    books: part.books.map((b, i) =>
      layoutBook(b, x + SHELF_PAD, floor - (n - i) * pitch + BOOK_GAP, COL_W - 2 * SHELF_PAD, thickness, measure),
    ),
    sprout: n === 0 ? { x: labelRight + 16, y: floor - 32, w: 36, h: 32 } : null,
  };
}

/** 공유 이미지 배치. nickname이 없으면(실패 포함) "나의 2026 책장" */
export function layoutShareImage(data: ShareInput, measure: Measure, nickname?: string | null): ShareLayout {
  const reading = data.reading.map((b): Book => ({ ...b, isReading: true }));
  const parts: Part[] = data.months.map(({ month, books }) => ({
    key: month,
    finished: books.length,
    continued: false,
    books: [...(month === 12 ? reading : []), ...books.map((b): Book => ({ ...b, isReading: false }))],
  }));
  if (data.someday.length > 0) {
    const books = data.someday.map((b): Book => ({ ...b, isReading: false }));
    parts.push({ key: "someday", finished: books.length, continued: false, books });
  }
  const { pages, thickness, halves } = paginate(parts);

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
    pages: pages.map((columns, index): SharePage => {
      const top = index === 0 ? FRAME_TOP_FIRST : FRAME_TOP_REST;
      const shelves = columns.flatMap((column, c) => {
        const slack = Math.max(0, innerHeight(index) - columnHeight(column, thickness)) / Math.max(1, column.length);
        const stretch = halves ? slack : Math.min(slack, MAX_STRETCH);
        const x = PAD_X + FRAME_PAD + c * (COL_W + COL_GAP);
        let y = top + FRAME_PAD;
        return column.map((part) => {
          const h = partHeight(part.books.length, thickness) + stretch;
          const shelf = layoutShelf(part, x, y, h, thickness, measure);
          y += h + SHELF_GAP;
          return shelf;
        });
      });
      // 마지막 장에 책이 적으면 틀을 내용 높이에 맞추고 하단 문구도 따라 올린다 (빈 틀이 크게 남지 않게)
      const bottom = Math.max(...shelves.map((s) => s.row.y + s.row.h)) + FRAME_PAD;
      const footerY = bottom + FOOTER_BASELINE - FRAME_BOTTOM;
      return {
        logo: { icon: { x: PAD_X, y: LOGO_TOP, w: LOGO_ICON, h: LOGO_ICON }, text: logoText },
        head: index === 0 ? layoutHead() : null,
        pageLabel: pageLabel(index),
        frame: { x: PAD_X, y: top, w: CONTENT_W, h: bottom - top },
        shelves,
        footer: text(`독서잉에서 나만의 ${data.year} 책장`, PAD_X, footerY, 26, "body"),
        attribution: text(SHARE_ATTRIBUTION, CONTENT_RIGHT, footerY, 26, "body", "right"),
      };
    }),
  };
}
