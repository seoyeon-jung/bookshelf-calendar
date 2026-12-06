/**
 * 연간 책장 계산 (#50, 기획서 4.8): 요약 문구, 완독 시점 문구, 선반 한 칸에 책등 맞추기, 빈 선반 소품.
 * (Node 확인 스크립트에서도 import하므로 확장자를 붙인 shelf/* 파일만 import한다)
 */
import { ratioWidth, widthCapFor } from "./spineImage.ts";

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

/** 선반 오른쪽 위 완독 권수 "3권". 0권이면 null (소품이 있는 빈 선반은 숨긴다) */
export function shelfCountLabel(count: number): string | null {
  return count > 0 ? `${count}권` : null;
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

// ---- 실제 비율 책등 (#79) ----
// 연간 책장은 책 1권이 한 번만 놓이므로 서재처럼 실제 판형 비율로 그린다.
// 선반 13칸이 한 화면에 이어져야 해서 서재(0.75px/mm)보다 작게 1mm = 0.25px로, 지금 책등 영역 높이(58px) 안에 넣는다.
// [추측] 배율·기본값은 390px 화면 기준으로 정한 값

export const YEAR_PX_PER_MM = 0.25;
export const YEAR_HEIGHT_MIN = 40;
/** 세로를 모를 때의 높이(px) = 200mm */
export const YEAR_HEIGHT_DEFAULT = 50;
/** 두께를 모를 때의 폭(px) = 20mm */
export const YEAR_WIDTH_DEFAULT = 5;

/** 책 세로(mm) → 책등 높이(px). 0.25px/mm, 40~58px(책등 영역 높이), 모르면(null, 0 이하) 50px */
export function yearSpineHeight(lengthMm: number | null): number {
  if (lengthMm === null || lengthMm <= 0) return YEAR_HEIGHT_DEFAULT;
  const h = Math.round(lengthMm * YEAR_PX_PER_MM);
  return Math.min(SHELF_SPINE_AREA, Math.max(YEAR_HEIGHT_MIN, h));
}

/** 이미지를 불러오기 전·대체 책등의 폭: 두께(mm) × 0.25px, 최소 4px, 상한 높이 × 0.35, 모르면 5px */
export function yearSpineWidth(thicknessMm: number | null, height: number): number {
  if (thicknessMm === null || thicknessMm <= 0) return YEAR_WIDTH_DEFAULT;
  const w = Math.round(thicknessMm * YEAR_PX_PER_MM);
  return Math.min(widthCapFor(height), Math.max(YEAR_SPINE_MIN_WIDTH, w));
}

/** 책등 이미지를 불러온 뒤의 폭: 이미지 폭/높이 × 책등 높이, 최소 4px, 상한 높이 × 0.35 */
export function yearImageWidth(naturalWidth: number, naturalHeight: number, height: number): number {
  const w = ratioWidth(naturalWidth, naturalHeight, height);
  return Math.min(widthCapFor(height), Math.max(YEAR_SPINE_MIN_WIDTH, w));
}

export type VariableSpineFit = {
  /** 그릴 책들의 폭(px). 앞에서부터 visible권 */
  widths: number[];
  visible: number;
  /** 다 못 꽂아서 "+N"으로 보여 줄 책 수 */
  hidden: number;
};

/**
 * 폭이 서로 다른 책등을 선반 한 칸(available)에 꽂는다 (fitSpines의 가변 폭 판).
 * - 원래 폭으로 들어가면 그대로
 * - 넘치면 모든 책을 같은 비율로 줄이되(내림) 최소 폭(4px) 아래로는 줄이지 않는다.
 *   최소 폭에 닿은 책은 4px로 두고, 남는 너비를 나머지 책에 같은 비율로 다시 나눈다 (두꺼운 책이 더 얇아지지 않음)
 * - 모두 최소 폭이어도 넘치면 앞에서부터 들어가는 만큼만 최소 폭으로 그리고 나머지는 "+N" (배지 너비 포함)
 */
export function fitVariableSpines(widths: number[], available: number): VariableSpineFit {
  const n = widths.length;
  if (n === 0) return { widths: [], visible: 0, hidden: 0 };
  const gaps = YEAR_SPINE_GAP * (n - 1);
  const total = widths.reduce((a, b) => a + b, 0);
  if (total + gaps <= available) return { widths: [...widths], visible: n, hidden: 0 };

  if (n * YEAR_SPINE_MIN_WIDTH + gaps <= available) {
    const fixed = new Array<boolean>(n).fill(false);
    let result = widths.map((w) => Math.max(YEAR_SPINE_MIN_WIDTH, w));
    // 최소 폭에 닿는 책이 생길 때마다 그 책을 고정하고 다시 나눈다 (최대 n번)
    for (let round = 0; round < n; round++) {
      const fixedCount = fixed.filter(Boolean).length;
      const free = available - gaps - fixedCount * YEAR_SPINE_MIN_WIDTH;
      const rest = widths.reduce((sum, w, i) => (fixed[i] ? sum : sum + w), 0);
      const k = rest > 0 ? free / rest : 0;
      let newlyFixed = false;
      result = widths.map((w, i) => {
        if (fixed[i]) return YEAR_SPINE_MIN_WIDTH;
        const scaled = Math.floor(w * k);
        if (scaled < YEAR_SPINE_MIN_WIDTH) {
          fixed[i] = true;
          newlyFixed = true;
          return YEAR_SPINE_MIN_WIDTH;
        }
        return Math.min(w, scaled);
      });
      if (!newlyFixed) break;
    }
    return { widths: result, visible: n, hidden: 0 };
  }

  // v권 + "+N" = v*(최소 폭+간격) + 배지 너비 ≤ available (fitSpines와 같은 계산)
  const step = YEAR_SPINE_MIN_WIDTH + YEAR_SPINE_GAP;
  const visible = Math.max(0, Math.min(n, Math.floor((available - MORE_BADGE_WIDTH) / step)));
  return { widths: new Array<number>(visible).fill(YEAR_SPINE_MIN_WIDTH), visible, hidden: n - visible };
}

/** fitVariableSpines 결과가 차지하는 너비(px). 확인 스크립트와 화면 계산에 같이 쓴다 */
export function variableSpinesWidth(fit: VariableSpineFit): number {
  const spines = fit.widths.reduce((a, b) => a + b, 0) + Math.max(0, fit.visible - 1) * YEAR_SPINE_GAP;
  if (fit.hidden === 0) return spines;
  return spines + (fit.visible > 0 ? YEAR_SPINE_GAP : 0) + MORE_BADGE_WIDTH;
}
