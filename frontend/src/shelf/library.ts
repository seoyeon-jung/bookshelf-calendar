/**
 * 서재 책장 계산 (#77): 상태별 선반, 책등 크기(실제 판형 → 서비스 비율), 줄 나누기, 책등 모양·글자.
 * (Node 확인 스크립트에서도 import하므로 확장자를 붙인 shelf/* 파일만 import한다)
 */
import { finishedLabel } from "./quickDone.ts";
import { imageStatus, ratioWidth, widthCapFor, type SpineImageState } from "./spineImage.ts";

// 책등 이미지 판정은 세 화면 공용(spineImage.ts, #79). 서재 쪽 이름으로도 그대로 쓸 수 있게 다시 내보낸다
export { PLACEHOLDER_RATIO, isPlaceholderSpine, type SpineImageState } from "./spineImage.ts";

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
  bookInfoUnavailableReason: "NOT_FOUND" | "TEMPORARY" | "PENDING" | null;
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

// ---- 책등 크기 (실제 비율, 사용자 결정 12/5) ----
// 서재는 책 1권이 한 번만 놓이므로 실제 판형 비율로 그린다: 1mm = 0.75px (세로 200mm 책 → 150px). 1.1px는 화면에 너무 커서 줄였다 (사용자 피드백 12/5).
// 아주 작거나 큰 판형은 높이 120~180px로 보정한다. [추측] 배율·보정 범위는 390px 화면을 기준으로 정한 값.
// 폭 24px 하한은 WCAG 2.2 AA 2.5.8(최소 터치 크기 24px) 기준. 프로젝트의 44px 규칙 대신 이 기준을 쓰는 것은 사용자 승인(12/5).
// 높이가 120px 이상이라 누르는 면적은 충분하다.

export const SPINE_PX_PER_MM = 0.75;
export const SPINE_HEIGHT_MIN = 120;
export const SPINE_HEIGHT_MAX = 180;
/** 세로를 모를 때의 높이(px) = 200mm */
export const SPINE_HEIGHT_DEFAULT = 150;

export const SPINE_WIDTH_MIN = 24;
/** 두께를 모를 때의 폭(px). 하한 24px보다 조금 넓게 둬서 "두께 정보 없음"이 가장 얇은 책처럼 보이지 않게 한다 */
export const SPINE_WIDTH_DEFAULT = 28;

/** 책 세로(mm) → 책등 높이(px). 0.75px/mm, 120~180px, 모르면(null, 0 이하) 150px */
export function libraryHeight(lengthMm: number | null): number {
  if (lengthMm === null || lengthMm <= 0) return SPINE_HEIGHT_DEFAULT;
  const h = Math.round(lengthMm * SPINE_PX_PER_MM);
  return Math.min(SPINE_HEIGHT_MAX, Math.max(SPINE_HEIGHT_MIN, h));
}

/**
 * 책등 폭 상한(px) = 높이 × 플레이스홀더 기준 비율(0.35), 내림.
 * 이보다 넓은 이미지는 진짜 책등이 아니라고 보므로 폭도 여기까지 (정수 계산이라 소수 오차 없음)
 */
export function spineWidthMax(height: number): number {
  return widthCapFor(height);
}

/** 책 두께(mm) → 책등 폭(px). 높이와 같은 배율, 24px ~ 높이 × 0.35, 모르면 기본 폭 */
export function libraryWidth(thicknessMm: number | null, height: number): number {
  if (thicknessMm === null || thicknessMm <= 0) return SPINE_WIDTH_DEFAULT;
  const w = Math.round(thicknessMm * SPINE_PX_PER_MM);
  return Math.min(spineWidthMax(height), Math.max(SPINE_WIDTH_MIN, w));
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

// ---- 빈자리 소품 (#108) ----

export type LibraryDecor = { kind: "cat" | "plant" | "mug" | "lamp"; width: number; height: number };

/** 소품 크기(px). 폭은 ShelfDecor의 원래 비율을 올림한 값. 책(120~180px)보다 작게 둔다 */
const DECOR: Record<LibraryDecor["kind"], LibraryDecor> = {
  cat: { kind: "cat", width: 104, height: 60 },
  plant: { kind: "plant", width: 61, height: 88 },
  mug: { kind: "mug", width: 48, height: 42 },
  lamp: { kind: "lamp", width: 65, height: 92 },
};

/** 선반마다 놓을 소품. 상태로 정해서 다시 열어도 같다 */
const SHELF_DECOR: Record<LibraryStatus, LibraryDecor["kind"][]> = {
  READING: ["cat"],
  PAUSED: ["mug", "lamp"],
  DONE: ["mug", "plant"],
  WISH: ["plant", "lamp"],
};

/** 소품 사이 간격과 오른쪽 끝 여백(px). CSS .decor의 gap·padding-right와 같다 */
export const DECOR_GAP = 14;
/** 책과 소품 사이에 적어도 비워 둘 폭(px). 책이 다 꽂힌 줄처럼 보이면 소품을 두지 않는다 */
export const DECOR_CLEARANCE = 24;
/** 빈 선반의 안내 문구가 차지하는 폭(px)으로 본 값 */
export const EMPTY_TEXT_WIDTH = 160;

/** 선반 마지막 줄의 남는 자리에 놓을 소품. 다 못 놓으면 앞의 것부터 빼고, 자리가 없으면 빈 배열 (책이 늘면 저절로 사라진다) */
export function libraryDecor(status: LibraryStatus, usedWidth: number, rowWidth: number): LibraryDecor[] {
  const items = SHELF_DECOR[status].map((kind) => DECOR[kind]);
  const free = rowWidth - usedWidth - DECOR_CLEARANCE;
  while (items.length > 0 && items.reduce((sum, d) => sum + d.width + DECOR_GAP, 0) > free) items.shift();
  return items;
}

/** 한 줄에 꽂힌 책등들의 폭 합 (사이 간격 포함) */
export function rowUsedWidth(widths: number[]): number {
  return widths.reduce((sum, w) => sum + w, 0) + LIBRARY_SPINE_GAP * Math.max(0, widths.length - 1);
}

// ---- 책등 모양·글자 ----

/** 제목 자리에 보여 줄 글자: 도서 정보 제목, 없으면 대체 문구 (기록과 링크는 그대로 둔다) */
export function libraryBookTitle(book: LibraryBook): string {
  if (book.bookInfo?.title) return book.bookInfo.title;
  if (book.source === "CUSTOM") return "직접 등록한 책";
  if (book.bookInfoUnavailableReason === "TEMPORARY") return "책 정보를 불러오지 못했습니다";
  // #98 점진 로딩: 아직 채우는 중
  if (book.bookInfoUnavailableReason === "PENDING") return "불러오는 중…";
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
  const height = libraryHeight(info?.length ?? null);
  return {
    kind: url ? "image" : "color",
    url,
    width: libraryWidth(info?.height ?? null, height),
    height,
    reread: (book.currentCycle?.cycleNo ?? 0) >= 2,
    colorKey: book.color,
    title: libraryBookTitle(book),
  };
}

// ---- 책등 이미지 실제 비율 ----
// 판형 mm로 정한 폭에 이미지를 꽉 채우면(cover) 위아래·좌우가 잘려 책등 글자가 잘린다.
// 그래서 높이는 판형 그대로 두고, 폭은 불러온 이미지의 실제 비율로 다시 정한다.

/** 이미지 비율 × 책등 높이 = 폭. 24px보다 좁으면 24px(이미지는 가운데, 남는 폭은 책 색), 높이 × 0.35까지 */
export function imageSpineWidth(naturalWidth: number, naturalHeight: number, height: number): number {
  const w = ratioWidth(naturalWidth, naturalHeight, height);
  return Math.min(spineWidthMax(height), Math.max(SPINE_WIDTH_MIN, w));
}

/**
 * 이미지를 불러온 결과를 책등 모양에 반영한다. 불러오기 전(undefined)은 판형 폭으로 자리만 잡고,
 * 진짜 책등이면 실제 비율 폭, 플레이스홀더·실패면 색 책등 + 세로 제목 (폭은 판형 폭)
 */
export function resolveFace(face: SpineFace, state: SpineImageState | undefined): SpineFace {
  if (face.kind !== "image" || state === undefined) return face;
  if (state.kind === "failed" || imageStatus(state) === "fallback") {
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

// ---- 화면 배치 (#135, 사용자 결정 12/24) ----
// 읽는 중·잠시 멈춤은 항상 선반으로, 읽고 싶은 책·완독은 작은 책장 칸을 눌렀을 때만 펼친다 (완독은 책장·올해 책장에서도 보인다)

export type FoldedShelf = "wish" | "done";

/** 작은 책장 칸 순서와 URL 값(?tab=) */
export const FOLDED_SHELVES: { key: FoldedShelf; status: LibraryStatus }[] = [
  { key: "wish", status: "WISH" },
  { key: "done", status: "DONE" },
];

/** URL의 ?tab= 값 = 펼친 칸. 없거나 모르는 값(예전 ?tab=paused 포함)이면 모두 닫힘 */
export function parseFolded(value: string | null): FoldedShelf | null {
  return FOLDED_SHELVES.find((f) => f.key === value)?.key ?? null;
}

/** 칸을 눌렀을 때 펼쳐질 칸: 펼친 칸을 다시 누르면 닫고, 다른 칸이면 그 칸만 펼친다 */
export function toggleFolded(open: FoldedShelf | null, pressed: FoldedShelf): FoldedShelf | null {
  return open === pressed ? null : pressed;
}

/** 서재 화면: 항상 보이는 선반 2개, 작은 책장 칸 2개, 펼친 칸의 선반(없으면 null) */
export function libraryView<T extends { status: LibraryStatus }>(
  items: T[],
  open: FoldedShelf | null,
): { always: LibraryShelf<T>[]; folded: { key: FoldedShelf; shelf: LibraryShelf<T> }[]; opened: LibraryShelf<T> | null } {
  const shelves = groupShelves(items);
  const shelfOf = (status: LibraryStatus) => shelves.find((s) => s.status === status)!;
  const folded = FOLDED_SHELVES.map((f) => ({ key: f.key, shelf: shelfOf(f.status) }));
  return {
    always: [shelfOf("READING"), shelfOf("PAUSED")],
    folded,
    opened: folded.find((f) => f.key === open)?.shelf ?? null,
  };
}

/** 작은 책장 칸에 그리는 최대 권수 (320px 화면의 칸 너비 기준) */
export const MINI_SPINE_MAX = 8;
const MINI_WIDTHS = [12, 10, 13, 11];
const MINI_HEIGHTS = [48, 42, 46, 50, 44];

/** 작은 책장 칸의 책: 앞에서부터 최대 8권. 크기는 장식이라 자리마다 정해 둔 값 */
export function miniSpines(colors: string[]): { color: string; width: number; height: number }[] {
  return colors.slice(0, MINI_SPINE_MAX).map((color, i) => ({
    color,
    width: MINI_WIDTHS[i % MINI_WIDTHS.length],
    height: MINI_HEIGHTS[i % MINI_HEIGHTS.length],
  }));
}

// ---- 읽고 싶은 책 담기 (#135) ----

/** 검색 결과 한 줄의 상태 */
export type WishAddState =
  | { kind: "ready" }
  | { kind: "pending" }
  /** 이번에 담은 책 */
  | { kind: "added" }
  /** 전부터 서재에 있던 책 */
  | { kind: "in-shelf"; status: LibraryStatus };

/** 우선순위: 이번에 담음 > 담는 중 > 이미 서재에 있음 > 담을 수 있음 (담은 직후 목록에 나타나도 "담았습니다"로 남는다) */
export function wishAddState(
  itemId: number,
  books: readonly { itemId: number | null; status: LibraryStatus }[],
  pendingIds: ReadonlySet<number>,
  addedIds: ReadonlySet<number>,
): WishAddState {
  if (addedIds.has(itemId)) return { kind: "added" };
  if (pendingIds.has(itemId)) return { kind: "pending" };
  const book = books.find((b) => b.itemId === itemId);
  return book ? { kind: "in-shelf", status: book.status } : { kind: "ready" };
}

const IN_SHELF_TEXT: Record<LibraryStatus, string> = {
  READING: "읽는 중",
  PAUSED: "잠시 멈춤",
  DONE: "완독한 책",
  WISH: "담아 둔 책",
};

export function wishAddText(state: WishAddState): string {
  switch (state.kind) {
    case "ready":
      return "담기";
    case "pending":
      return "담는 중…";
    case "added":
      return "담았습니다";
    case "in-shelf":
      return IN_SHELF_TEXT[state.status];
  }
}

// ---- 상태 바꾸기 (#93) ----

/**
 * 상태 버튼 하나. change는 PATCH /api/me/books/{id}, reread는 POST .../reread(새 회독).
 * confirm이 있으면 한 번 더 묻는다: 완독(되돌릴 수 없고 완독 날짜가 오늘로 남는다),
 * 다시 읽기(새 회독이 생겨 되돌릴 수 없고 10권에 포함된다. 리뷰 반영: 완독 직후 같은 자리에 나오는 버튼이라 실수로 누르기 쉽다)
 */
export type StatusConfirm = { question: string; button: string };

export type StatusAction =
  | { kind: "change"; target: LibraryStatus; label: string; confirm: StatusConfirm | null }
  | { kind: "reread"; label: string; confirm: StatusConfirm | null };

/**
 * 지금 상태에서 누를 수 있는 버튼 (서재·달력 공용). 백엔드 전이표(UserBookStatus.TRANSITIONS)를 그대로 따른다:
 * WISH→READING, READING→DONE·PAUSED, PAUSED→READING, DONE은 다시 읽기(/reread)만.
 * 전이표에 없는 방향(예: READING→WISH)은 서버가 409를 주므로 버튼을 만들지 않는다
 */
export function statusActions(status: LibraryStatus): StatusAction[] {
  switch (status) {
    case "WISH":
      return [{ kind: "change", target: "READING", label: "읽기 시작", confirm: null }];
    case "READING":
      return [
        {
          kind: "change",
          target: "DONE",
          label: "완독",
          confirm: {
            question: "오늘 날짜로 완독할까요? 완독한 책은 다시 읽기로만 이어 읽을 수 있습니다.",
            button: "완독하기",
          },
        },
        { kind: "change", target: "PAUSED", label: "잠시 멈춤", confirm: null },
      ];
    case "PAUSED":
      return [{ kind: "change", target: "READING", label: "다시 읽기 시작", confirm: null }];
    case "DONE":
      return [
        {
          kind: "reread",
          label: "다시 읽기",
          confirm: {
            question: "처음부터 다시 읽을까요? 새 회독이 시작되고 읽는 중인 책으로 셉니다.",
            button: "다시 읽기",
          },
        },
      ];
  }
}

/**
 * 상태를 바꾼 뒤 알려 줄 문구 (#93 리뷰 반영: 누른 버튼이 사라지므로 결과를 문구로 남긴다).
 * 상태 이름이 모두 받침으로 끝나서 조사는 "으로"
 */
export function statusChangedText(status: LibraryStatus, reread: boolean, cycleNo: number | null): string {
  if (reread) return cycleNo ? `다시 읽기를 시작했습니다 (${cycleNo}회독).` : "다시 읽기를 시작했습니다.";
  return `${STATUS_LABEL[status]}으로 바꿨습니다.`;
}

/**
 * 달력 기록 한 줄(책·회독)에 상태 버튼을 붙일지 (#93 A안). 달력 응답에는 책의 지금 상태가 없어서
 * 이미 불러온 "읽는 중" 목록과 맞춰 본다: 같은 책의 지금 회독이 읽는 중이면 "READING", 아니면 null(버튼 없음).
 * 회독 번호까지 비교하는 이유: 다시 읽는 중인 책의 지난 회독 기록에서 완독을 누르면 지금 회독이 완독되기 때문
 */
export function readingStatusOf(
  readingItems: { userBookId: number; currentCycle: { cycleNo: number } | null }[],
  userBookId: number,
  cycleNo: number,
): "READING" | null {
  const item = readingItems.find((b) => b.userBookId === userBookId);
  return item && item.currentCycle?.cycleNo === cycleNo ? "READING" : null;
}

/**
 * 서재에서 뺄 때 함께 지워지는 것 (#128). 회독은 읽는 중에도 1개라 수를 그대로 쓰지 않고,
 * 완독이거나 회독이 2개 이상(다시 읽는 중)일 때만 "완독 기록"이 있다고 알린다
 */
export function removeBookText(status: LibraryStatus, preview: { logCount: number; cycleCount: number }): string {
  const parts = [
    preview.logCount > 0 ? `하루 기록 ${preview.logCount}개` : null,
    status === "DONE" || preview.cycleCount > 1 ? "완독 기록" : null,
  ].filter((part) => part !== null);
  if (parts.length === 0) return "아직 남긴 기록이 없어 서재에서만 빠집니다.";
  return `${parts.join("와 ")}도 함께 지워지고 되돌릴 수 없습니다.`;
}

/**
 * 상태를 바꾼 책 한 권을 이미 받은 서재 목록에 바로 반영한다 (#142). 다시 불러오기를 기다리는 동안 이전 상태가 남지 않게.
 * 한 상태만 담은 목록(listStatus)이면 상태가 달라진 책을 뺀다. 새로 들어올 책은 도서 정보가 없어 다시 불러올 때 채운다
 */
export function applyStatusChange<S extends string, C, T extends { userBookId: number; status: S; currentCycle: C }>(
  items: T[],
  changed: { userBookId: number; status: S; currentCycle: C },
  listStatus: string,
): T[] {
  return items
    .map((item) =>
      item.userBookId === changed.userBookId
        ? { ...item, status: changed.status, currentCycle: changed.currentCycle }
        : item,
    )
    .filter((item) => item.userBookId !== changed.userBookId || listStatus === "ALL" || item.status === listStatus);
}
