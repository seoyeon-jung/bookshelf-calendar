/**
 * 책등 크기·색 계산 (기획서 4.5 표현 규칙)
 * - 두께 = 그날 읽은 쪽수. 쪽수가 없으면 그 책의 분량 단계(heightLevel)에 따른 기본 두께
 * - 높이 = 책 분량 단계
 * (Node 확인 스크립트에서도 import하므로 다른 파일을 import하지 않는다)
 */

export const SPINE_MIN_WIDTH = 3;
export const SPINE_MAX_WIDTH = 12;

/** 쪽수가 없는 기록의 기본 두께(px). 분량이 큰 책일수록 두껍다 */
const DEFAULT_WIDTH_BY_LEVEL: Record<number, number> = { 1: 5, 2: 6, 3: 8, 4: 10 };

/** 책등 높이(px). 선반 한 칸의 책등 영역(58px) 안에 들어간다 */
const HEIGHT_BY_LEVEL: Record<number, number> = { 1: 34, 2: 42, 3: 50, 4: 58 };

/** 두께(px) = clamp(3, round(2 + 쪽수/8), 12). 쪽수가 null이면 단계별 기본 두께 */
export function spineWidth(pagesRead: number | null, heightLevel: number): number {
  if (pagesRead === null) {
    return DEFAULT_WIDTH_BY_LEVEL[heightLevel] ?? DEFAULT_WIDTH_BY_LEVEL[2];
  }
  const w = Math.round(2 + pagesRead / 8);
  return Math.min(SPINE_MAX_WIDTH, Math.max(SPINE_MIN_WIDTH, w));
}

export function spineHeight(heightLevel: number): number {
  return HEIGHT_BY_LEVEL[heightLevel] ?? HEIGHT_BY_LEVEL[2];
}

const SPINE_COLOR_COUNT = 6;

/** 색 토큰 키("spine-3") → CSS 변수. 모르는 값이면 spine-1 (hex를 그대로 쓰지 않는다) */
export function spineColorVar(key: string): string {
  const n = Number(/^spine-(\d)$/.exec(key)?.[1]);
  const valid = n >= 1 && n <= SPINE_COLOR_COUNT;
  return `var(--spine-${valid ? n : 1})`;
}

/** 색 정보가 없는 책의 기본 색 키 (BookCard와 같은 규칙: seed를 6색에 나눠 배정) */
export function spineColorKey(seed: number): string {
  return `spine-${(Math.abs(seed) % SPINE_COLOR_COUNT) + 1}`;
}
