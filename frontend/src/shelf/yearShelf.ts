/**
 * 연간 책장 계산 (#50, 기획서 4.8): 요약 문구, 완독 시점 문구, 선반 한 칸에 책등 맞추기, 빈 선반 소품.
 * 올해 책장 화면과 공유 이미지의 칸 채우기는 bookCase.ts가 한다 (#141).
 * (Node 확인 스크립트에서도 import하므로 확장자를 붙인 shelf/* 파일만 import한다)
 */
import { imageStatus, ratioWidth, widthCapFor, type SpineImageState } from "./spineImage.ts";

/** 연간 책장 책등 기본 두께(px). 연간 책장에는 쪽수가 없어서 한 가지 두께로 꽂는다 */
export const YEAR_SPINE_WIDTH = 14;
/** 책이 많을 때 줄일 수 있는 최소 두께(px) */
export const YEAR_SPINE_MIN_WIDTH = 4;
/** 책등 사이 간격(px) */
export const YEAR_SPINE_GAP = 2;
/** 최소 두께로도 다 못 꽂을 때 끝에 붙이는 "+N" 표시 너비(px) */
export const MORE_BADGE_WIDTH = 24;
/** 390px 화면의 선반 안쪽 너비(px). 실제 너비를 재지 못했을 때 쓴다 */
export const DEFAULT_SHELF_WIDTH = 316;
/** 눕힌 책 한 권의 두께(px)와 책등 영역 높이(px) */
export const LYING_THICKNESS = 5;
export const SHELF_SPINE_AREA = 58;
/** 눕힌 책 더미와 책등 사이 간격(px) */
export const LYING_GAP = 6;

export type FinishedPrecision = "DAY" | "MONTH" | "YEAR";

/** 요약 계산에 필요한 필드만 (YearShelfSummary와 구조가 같으면 그대로 넘길 수 있다) */
export type SummaryInput = {
  totalFinished: number;
  mostReadMonths: number[];
  rereadBooks: number;
};

export type SummaryText =
  | { empty: true }
  | {
      empty: false;
      /** "총 3권" */
      total: string;
      /** 가장 많이 읽은 달: "3월", 동률이면 "3월·5월". 달을 아는 완독이 없으면 null */
      mostRead: string | null;
      /** "재독 1권". 재독한 책이 없으면 null (숨긴다) */
      reread: string | null;
    };

/** 상단 요약. 완독 0권이면 empty (화면은 안내 문구와 "올해 읽은 책 꽂기" 버튼을 보여 준다) */
export function yearSummary(summary: SummaryInput): SummaryText {
  if (summary.totalFinished === 0) return { empty: true };
  return {
    empty: false,
    total: `총 ${summary.totalFinished}권`,
    mostRead: summary.mostReadMonths.length > 0 ? summary.mostReadMonths.map((m) => `${m}월`).join("·") : null,
    reread: summary.rereadBooks > 0 ? `재독 ${summary.rereadBooks}권` : null,
  };
}

export type StatsInput = SummaryInput & {
  /** 가장 많이 읽은 달의 완독 권수 */
  mostReadCount: number;
};

export type YearStats =
  | { empty: true }
  | {
      empty: false;
      /** 올해 꽂은 책: "12권" */
      total: string;
      /** 가장 많이 읽은 달: "8월", 동률이면 "3월·11월". 달을 아는 완독이 없으면 null */
      mostRead: string | null;
      /** 그 달 권수: "5권". mostRead가 null이면 null */
      mostReadCount: string | null;
      /** 다시 읽은 책: "2권" (0권도 표시) */
      reread: string;
    };

/** 연간 책장 숫자 카드 3개 (#58). 완독 0권이면 empty (화면은 기존 안내 문구를 보여 준다) */
export function yearStats(summary: StatsInput): YearStats {
  if (summary.totalFinished === 0) return { empty: true };
  const hasMonth = summary.mostReadMonths.length > 0;
  return {
    empty: false,
    total: `${summary.totalFinished}권`,
    mostRead: hasMonth ? summary.mostReadMonths.map((m) => `${m}월`).join("·") : null,
    mostReadCount: hasMonth ? `${summary.mostReadCount}권` : null,
    reread: `${summary.rereadBooks}권`,
  };
}

/**
 * 카드의 완독 시점 문구. MONTH·YEAR의 finishedAt은 그 달 1일·그 해 1월 1일이라 날짜로 보여 주지 않는다.
 * DAY "3월 14일 완독", MONTH "3월 중 완독", YEAR "2026 완독"
 */
export function yearFinishedLabel(finishedAt: string, precision: FinishedPrecision): string {
  const year = finishedAt.slice(0, 4);
  const month = Number(finishedAt.slice(5, 7));
  const day = Number(finishedAt.slice(8, 10));
  switch (precision) {
    case "DAY":
      return `${month}월 ${day}일 완독`;
    case "MONTH":
      return `${month}월 중 완독`;
    case "YEAR":
      return `${year} 완독`;
  }
}

export type SpineFit = {
  /** 책등 한 권의 두께(px) */
  width: number;
  /** 그릴 책 수 (앞에서부터) */
  visible: number;
  /** 다 못 꽂아서 "+N"으로 보여 줄 책 수 */
  hidden: number;
};

/**
 * 선반 한 칸에 count권을 꽂을 때 책등 두께. 선반 너비(available)를 넘지 않는다.
 * - 기본 두께로 들어가면 기본 두께
 * - 안 들어가면 너비에 맞춰 줄이되 최소 두께 아래로는 줄이지 않는다
 * - 최소 두께로도 안 들어가면 들어가는 만큼만 그리고 나머지는 "+N" (표시 너비까지 포함해 넘지 않는다)
 */
export function fitSpines(count: number, available: number): SpineFit {
  if (count <= 0) return { width: YEAR_SPINE_WIDTH, visible: 0, hidden: 0 };
  const fitted = Math.floor((available - YEAR_SPINE_GAP * (count - 1)) / count);
  if (fitted >= YEAR_SPINE_MIN_WIDTH) {
    return { width: Math.min(YEAR_SPINE_WIDTH, fitted), visible: count, hidden: 0 };
  }
  // v권 + "+N" = v*(두께+간격) + 표시 너비 ≤ available
  const step = YEAR_SPINE_MIN_WIDTH + YEAR_SPINE_GAP;
  const visible = Math.max(0, Math.min(count, Math.floor((available - MORE_BADGE_WIDTH) / step)));
  return { width: YEAR_SPINE_MIN_WIDTH, visible, hidden: count - visible };
}

/** fitSpines 결과가 차지하는 너비(px). 확인 스크립트와 화면 계산에 같이 쓴다 */
export function spinesWidth(fit: SpineFit): number {
  const spines = fit.visible * fit.width + Math.max(0, fit.visible - 1) * YEAR_SPINE_GAP;
  if (fit.hidden === 0) return spines;
  return spines + (fit.visible > 0 ? YEAR_SPINE_GAP : 0) + MORE_BADGE_WIDTH;
}

/** 눕힌 책 한 권의 두께(px). 많아도 책등 영역 높이 안에 쌓이게 줄인다 */
export function lyingThickness(count: number): number {
  if (count <= 0) return LYING_THICKNESS;
  return Math.max(1, Math.min(LYING_THICKNESS, Math.floor(SHELF_SPINE_AREA / count)));
}

/**
 * 눕힌 책 더미가 선반에서 차지하는 너비(px, 책등과의 간격 포함). 책이 없으면 0.
 * @param lengths 눕힌 책들의 길이(= 세웠을 때 높이, spineHeight)
 */
export function lyingStackWidth(lengths: number[]): number {
  return lengths.length === 0 ? 0 : Math.max(...lengths) + LYING_GAP;
}

export type PropKind = "plant" | "bookend" | "frame";

const PROP_KINDS: PropKind[] = ["plant", "bookend", "frame"];

/** 책이 없는 달 선반의 소품. 달 번호로 정해서 다시 열어도 같다 */
export function propKind(month: number): PropKind {
  return PROP_KINDS[(((month - 1) % 3) + 3) % 3];
}

// ---- 같은 책은 한 번만 (#107) ----

type CycleOf = { userBookId: number; cycleNo: number };

type OncePerBookInput = {
  months: { month: number; books: CycleOf[] }[];
  someday: CycleOf[];
  reading: CycleOf[];
  summary: { totalFinished: number; mostReadMonths: number[]; mostReadCount: number; rereadBooks: number };
};

/**
 * 서버는 회독(다시 읽기)마다 한 권씩 주므로, 같은 책은 한 번만 남기고 권수도 책 수로 다시 센다.
 * - 달을 아는 완독이 있으면 그중 마지막 달, 없으면 달 모름('언젠가'). 같은 자리에 둘이면 마지막 회독을 남긴다
 * - 회독 수는 올해 끝낸 회독 중 가장 큰 값 ("2회독" 표시)
 * - 올해 완독한 책을 지금 다시 읽는 중이면 완독한 자리에만 둔다
 * 화면에서만 합친다 (회독 기록은 서버에 그대로 있다)
 */
export function oncePerBook<S extends OncePerBookInput>(shelf: S): S {
  type Book = S["months"][number]["books"][number];
  const kept = new Map<number, Book>();
  const maxCycle = new Map<number, number>();
  // 달 모름 → 1월 → 12월 순서로 덮어쓰면 마지막 달의 회독이 남는다
  for (const books of [shelf.someday, ...shelf.months.map((m) => m.books)]) {
    const here = new Map<number, Book>();
    for (const b of books) {
      const before = here.get(b.userBookId);
      if (!before || b.cycleNo > before.cycleNo) here.set(b.userBookId, b);
      maxCycle.set(b.userBookId, Math.max(maxCycle.get(b.userBookId) ?? 0, b.cycleNo));
    }
    for (const [id, b] of here) kept.set(id, b);
  }
  const once = <T extends CycleOf>(books: T[]): T[] =>
    books
      .filter((b) => kept.get(b.userBookId) === b)
      .map((b) => ({ ...b, cycleNo: maxCycle.get(b.userBookId) ?? b.cycleNo }));

  const months = shelf.months.map((m) => ({ ...m, books: once(m.books) }));
  const mostReadCount = Math.max(0, ...months.map((m) => m.books.length));
  return {
    ...shelf,
    months,
    someday: once(shelf.someday),
    reading: shelf.reading.filter((b) => !kept.has(b.userBookId)),
    summary: {
      ...shelf.summary,
      totalFinished: kept.size,
      mostReadCount,
      mostReadMonths: mostReadCount === 0 ? [] : months.filter((m) => m.books.length === mostReadCount).map((m) => m.month),
    },
  };
}

/** 제목 아래 한 줄: "올해 40권을 읽었고, 7월에 가장 많이 읽었습니다". 네 달 이상 같으면 길기만 해서 달은 뺀다 */
export function yearLine(summary: Pick<SummaryInput, "totalFinished" | "mostReadMonths">): { total: string; rest: string } {
  const most = summary.mostReadMonths;
  return {
    total: `${summary.totalFinished}권`,
    rest:
      most.length > 0 && most.length <= 3
        ? `을 읽었고, ${most.map((m) => `${m}월`).join("·")}에 가장 많이 읽었습니다`
        : "을 읽었습니다",
  };
}

// ---- 눕힌 책 (빠른 등록 뒤 확인 시트) ----

/** 눕힌 책의 길이(칸 너비의 %). 분량이 큰 책일수록 길다 */
const LENGTH_BY_LEVEL: Record<number, number> = { 1: 85, 2: 90, 3: 95, 4: 100 };

export function lyingLength(heightLevel: number): number {
  return LENGTH_BY_LEVEL[heightLevel] ?? LENGTH_BY_LEVEL[2];
}

// ---- 올해 책장의 책등 (#141) ----

/** 실제 판형 1mm = 0.72px. 182px 칸에 맞춰 118~156px */
const YEAR_PX_PER_MM = 0.72;
const YEAR_HEIGHT = { min: 118, max: 156, unknown: 144 };
/** 예스24 책등 이미지의 최소 폭(px). 실제 비율대로면 아주 얇은 책도 보이게 */
const YEAR_IMAGE_MIN = 10;
/** 이미지가 없는 책의 최소 폭(px). 세로 제목 한 줄(13px)과 가장자리가 들어간다 */
const YEAR_COLOR_MIN = 20;

export type YearSpine = { kind: "image" | "color"; width: number; height: number; loading: boolean };

/**
 * 책 한 권의 모양과 크기. 예스24 책등 이미지가 있으면 실제 비율로, 없거나 못 불러오면 색 책등으로 그린다.
 * 이미지를 불러오기 전에는 판형 두께로 자리만 잡는다.
 */
export function yearSpine(
  book: { spineUrl: string | null; lengthMm: number | null; thicknessMm: number | null },
  image: SpineImageState | undefined,
): YearSpine {
  const mm = (value: number | null) => (value !== null && value > 0 ? value * YEAR_PX_PER_MM : null);
  const length = mm(book.lengthMm);
  const height = length === null ? YEAR_HEIGHT.unknown : Math.round(Math.min(YEAR_HEIGHT.max, Math.max(YEAR_HEIGHT.min, length)));
  const clamp = (width: number, min: number) => Math.round(Math.min(widthCapFor(height), Math.max(min, width)));
  const status = book.spineUrl === null ? "fallback" : imageStatus(image);
  if (status === "ok" && image?.kind === "loaded") {
    return { kind: "image", width: clamp(ratioWidth(image.naturalWidth, image.naturalHeight, height), YEAR_IMAGE_MIN), height, loading: false };
  }
  const thickness = mm(book.thicknessMm) ?? 0;
  if (status === "loading") return { kind: "image", width: clamp(thickness, 14), height, loading: true };
  return { kind: "color", width: clamp(thickness, YEAR_COLOR_MIN), height, loading: false };
}
