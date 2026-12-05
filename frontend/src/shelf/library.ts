/**
 * 서재 책장 계산 (#77): 상태별 선반, 책등 크기(실제 판형 → 서비스 비율), 줄 나누기, 책등 모양·글자.
 * (Node 확인 스크립트에서도 import하므로 확장자를 붙인 shelf/* 파일만 import한다)
 */
import { finishedLabel } from "./quickDone.ts";

export type LibraryStatus = "READING" | "PAUSED" | "DONE" | "WISH";

/** 계산에 필요한 서재 항목 필드만 (MyBookItem과 구조가 같으면 그대로 넘길 수 있다) */
export type LibraryBook = {
  userBookId: number;
  status: LibraryStatus;
  source: "YES24" | "CUSTOM";
  /** 서버가 정한 책등 색 키 ("spine-1" ~ "spine-6"). 달력과 같은 규칙 */
  color: string;
  currentCycle: {
    cycleNo: number;
    finishedAt: string | null;
    finishedPrecision: "DAY" | "MONTH" | "YEAR" | null;
  } | null;
  bookInfo: {
    title: string | null;
    spineUrl: string | null;
    /** 세로(책 높이) mm. 예스24 판형 값 */
    length: number | null;
    /** 두께 mm. 예스24 판형 값 */
    height: number | null;
  } | null;
  bookInfoUnavailableReason: "NOT_FOUND" | "TEMPORARY" | null;
};

/** 선반 순서 = 앱의 상태 순서 */
export const SHELF_ORDER: LibraryStatus[] = ["READING", "PAUSED", "DONE", "WISH"];

/** 앱의 기존 상태 이름 (하루 기록 화면 "잠시 멈춤", 안내 문구 "읽고 싶은 책"과 같은 표기) */
export const STATUS_LABEL: Record<LibraryStatus, string> = {
  READING: "읽는 중",
  PAUSED: "잠시 멈춤",
  DONE: "완독",
  WISH: "읽고 싶은 책",
};

const EMPTY_TEXT: Record<LibraryStatus, string> = {
  READING: "읽는 중인 책이 없습니다.",
  PAUSED: "잠시 멈춘 책이 없습니다.",
  DONE: "완독한 책이 없습니다.",
  WISH: "읽고 싶은 책이 없습니다.",
};

export type LibraryShelf<T> = {
  status: LibraryStatus;
  label: string;
  books: T[];
  /** "2권" */
  countText: string;
};

/** 상태별 선반 4개 (책이 없어도 선반은 둔다). 선반 안은 받은 순서(최근 담은 순) 그대로 */
export function groupShelves<T extends { status: LibraryStatus }>(items: T[]): LibraryShelf<T>[] {
  return SHELF_ORDER.map((status) => {
    const books = items.filter((b) => b.status === status);
    return { status, label: STATUS_LABEL[status], books, countText: `${books.length}권` };
  });
}

export function emptyShelfText(status: LibraryStatus): string {
  return EMPTY_TEXT[status];
}

/** 선반의 스크린리더 이름: "읽는 중, 2권" */
export function libraryShelfName(status: LibraryStatus, count: number): string {
  return `${STATUS_LABEL[status]}, ${count}권`;
}

// ---- 책등 크기 ----
// 실제 책 크기를 그대로 줄이면 390px에서 얇은 책이 너무 가늘어져서, 높이는 3단계로 묶고 두께는 24~44px 안으로 맞춘다.
// 폭 24px은 WCAG 2.2 AA 2.5.8(최소 터치 크기 24px) 기준. 프로젝트의 44px 규칙 대신 이 기준을 쓰는 것은 사용자 승인(12/5).
// 대신 높이를 120px 이상으로 둬서 누르는 면적을 확보한다.

/** 높이 3단계(px): 세로 200mm 이하(46판 등) / 230mm 이하(국판·신국판) / 그보다 큰 책 */
export const SPINE_HEIGHTS = [120, 136, 152] as const;
export const SPINE_HEIGHT_DEFAULT = SPINE_HEIGHTS[1];
const HEIGHT_STEPS_MM = [200, 230];

export const SPINE_WIDTH_MIN = 24;
export const SPINE_WIDTH_MAX = 44;
/** 두께를 모를 때의 폭(px) */
export const SPINE_WIDTH_DEFAULT = 30;
/** 이 두께(mm) 이하는 가장 얇게, 이 두께 이상은 가장 두껍게 */
const THICKNESS_MIN_MM = 10;
const THICKNESS_MAX_MM = 40;

/** 책 세로(mm) → 책등 높이(px). 모르면(null, 0 이하) 가운데 단계 */
export function libraryHeight(lengthMm: number | null): number {
  if (lengthMm === null || lengthMm <= 0) return SPINE_HEIGHT_DEFAULT;
  if (lengthMm <= HEIGHT_STEPS_MM[0]) return SPINE_HEIGHTS[0];
  if (lengthMm <= HEIGHT_STEPS_MM[1]) return SPINE_HEIGHTS[1];
  return SPINE_HEIGHTS[2];
}

/** 책 두께(mm) → 책등 폭(px). 10~40mm를 24~44px로 선형 변환(두께 순서 유지), 모르면 기본 폭 */
export function libraryWidth(thicknessMm: number | null): number {
  if (thicknessMm === null || thicknessMm <= 0) return SPINE_WIDTH_DEFAULT;
  const mm = Math.min(THICKNESS_MAX_MM, Math.max(THICKNESS_MIN_MM, thicknessMm));
  const ratio = (mm - THICKNESS_MIN_MM) / (THICKNESS_MAX_MM - THICKNESS_MIN_MM);
  return Math.round(SPINE_WIDTH_MIN + ratio * (SPINE_WIDTH_MAX - SPINE_WIDTH_MIN));
}

// ---- 줄 나누기 ----

/** 390px 화면의 선반 줄 안쪽 너비(px). 실제 너비를 재지 못했을 때 쓴다 (화면 390 - 좌우 여백 16·2 - 선반 안쪽 여백 8·2) */
export const DEFAULT_ROW_WIDTH = 342;
/** 책등 사이 간격(px) */
export const LIBRARY_SPINE_GAP = 4;

/**
 * 앞에서부터 한 줄에 들어갈 만큼 채우고, 넘치면 다음 줄로 (가로 스크롤 없음).
 * 줄보다 넓은 책등도 혼자 한 줄을 차지한다 (빠뜨리지 않는다)
 */
export function splitRows<T>(items: T[], widthOf: (item: T) => number, rowWidth: number, gap: number): T[][] {
  const rows: T[][] = [];
  let row: T[] = [];
  let used = 0;
  for (const item of items) {
    const w = widthOf(item);
    const next = row.length === 0 ? w : used + gap + w;
    if (row.length > 0 && next > rowWidth) {
      rows.push(row);
      row = [item];
      used = w;
    } else {
      row.push(item);
      used = next;
    }
  }
  if (row.length > 0) rows.push(row);
  return rows;
}

// ---- 책등 모양·글자 ----

/** 제목 자리에 보여 줄 글자: 도서 정보 제목, 없으면 대체 문구 (기록과 링크는 그대로 둔다) */
export function libraryBookTitle(book: LibraryBook): string {
  if (book.bookInfo?.title) return book.bookInfo.title;
  if (book.source === "CUSTOM") return "직접 등록한 책";
  if (book.bookInfoUnavailableReason === "TEMPORARY") return "책 정보를 불러오지 못했습니다";
  return "책 정보 없음";
}

export type SpineFace = {
  /** image: 예스24 책등 이미지, color: 서버 색 + 세로 제목 (이미지 없음·조회 실패·CUSTOM) */
  kind: "image" | "color";
  url: string | null;
  width: number;
  height: number;
  /** 2회독 이상 */
  reread: boolean;
  /** 대체 책등 색 (이미지를 불러오지 못했을 때도 쓴다) */
  colorKey: string;
  title: string;
};

/** 책등 한 권의 모양. 이미지 불러오기 실패(onError)는 화면에서 kind를 color로 바꿔 그린다 */
export function spineFace(book: LibraryBook): SpineFace {
  const info = book.bookInfo;
  const url = book.source === "YES24" && info?.spineUrl ? info.spineUrl : null;
  return {
    kind: url ? "image" : "color",
    url,
    width: libraryWidth(info?.height ?? null),
    height: libraryHeight(info?.length ?? null),
    reread: (book.currentCycle?.cycleNo ?? 0) >= 2,
    colorKey: book.color,
    title: libraryBookTitle(book),
  };
}

// ---- 책등 이미지 실제 비율 ----
// 판형 mm로 정한 폭에 이미지를 꽉 채우면(cover) 위아래·좌우가 잘려 책등 글자가 잘린다.
// 그래서 높이는 3단계 그대로 두고, 폭은 불러온 이미지의 실제 비율로 다시 정한다.

/** 이미지 책등 폭 상한(px). 높이 152px × 플레이스홀더 기준 0.35 = 53px라 진짜 책등은 거의 닿지 않는다 */
export const IMAGE_SPINE_MAX_WIDTH = 56;

/**
 * 진짜 책등 이미지는 아주 세로로 길다 (폭/높이 대략 0.05~0.25).
 * 예스24는 책등 이미지가 없을 때 404 대신 "이미지 준비중" 흰 이미지를 돌려줘서 onError가 불리지 않는다.
 * 이 비율보다 넓으면 그 대체 이미지로 보고 색 책등으로 바꾼다. [추측] 기준값 0.35는 실제 이미지 크기를 재 보지 않고 정한 값
 */
export const PLACEHOLDER_RATIO = 0.35;

export type SpineImageState = { kind: "loaded"; naturalWidth: number; naturalHeight: number } | { kind: "failed" };

/** 불러온 이미지가 진짜 책등이 아닌지 (크기를 모르면 진짜가 아니라고 본다) */
export function isPlaceholderSpine(naturalWidth: number, naturalHeight: number): boolean {
  if (naturalWidth <= 0 || naturalHeight <= 0) return true;
  return naturalWidth / naturalHeight > PLACEHOLDER_RATIO;
}

/** 이미지 비율 × 책등 높이 = 폭. 24px보다 좁으면 24px(이미지는 가운데, 남는 폭은 책 색), 56px까지 */
export function imageSpineWidth(naturalWidth: number, naturalHeight: number, height: number): number {
  const w = Math.round((naturalWidth / naturalHeight) * height);
  return Math.min(IMAGE_SPINE_MAX_WIDTH, Math.max(SPINE_WIDTH_MIN, w));
}

/**
 * 이미지를 불러온 결과를 책등 모양에 반영한다. 불러오기 전(undefined)은 판형 폭으로 자리만 잡고,
 * 진짜 책등이면 실제 비율 폭, 플레이스홀더·실패면 색 책등 + 세로 제목 (폭은 판형 폭)
 */
export function resolveFace(face: SpineFace, state: SpineImageState | undefined): SpineFace {
  if (face.kind !== "image" || state === undefined) return face;
  if (state.kind === "failed" || isPlaceholderSpine(state.naturalWidth, state.naturalHeight)) {
    return { ...face, kind: "color", url: null };
  }
  return { ...face, width: imageSpineWidth(state.naturalWidth, state.naturalHeight, face.height) };
}

/** 시트의 회독 문구: "2회독 · 2026-11-15 완독". 회독이 없으면(WISH) null */
export function cycleText(book: LibraryBook): string | null {
  const cycle = book.currentCycle;
  if (!cycle) return null;
  const finished = cycle.finishedAt ? ` · ${finishedLabel(cycle.finishedAt, cycle.finishedPrecision)} 완독` : "";
  return `${cycle.cycleNo}회독${finished}`;
}

/** 책등 버튼의 스크린리더 이름: "제목, 상태, N회독" (이미지 위에 글자를 겹치지 않으므로 제목은 여기로 준다) */
export function spineLabel(book: LibraryBook): string {
  const parts = [libraryBookTitle(book), STATUS_LABEL[book.status]];
  if (book.currentCycle) parts.push(`${book.currentCycle.cycleNo}회독`);
  return parts.join(", ");
}

/**
 * 색 키("spine-3") → BookCard의 colorSeed(2). BookCard는 seed를 6색에 나눠 표지 대체 색을 정하므로,
 * 이 값을 넘기면 시트의 대체 표지가 선반의 책등과 같은 색이 된다. 모르는 키는 0(spine-1)
 */
export function coverColorSeed(colorKey: string): number {
  const n = Number(/^spine-([1-6])$/.exec(colorKey)?.[1]);
  return Number.isNaN(n) ? 0 : n - 1;
}
