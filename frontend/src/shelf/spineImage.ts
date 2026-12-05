/**
 * 예스24 책등 이미지 공용 판정 (#79): 서재·월간 책장·연간 책장이 같은 규칙을 쓴다.
 * (Node 확인 스크립트에서도 import하므로 다른 파일을 import하지 않는다)
 */

/**
 * 진짜 책등 이미지는 아주 세로로 길다 (폭/높이 대략 0.05~0.25).
 * 예스24는 책등 이미지가 없을 때 404 대신 "이미지 준비중" 흰 이미지를 돌려줘서 onError가 불리지 않는다.
 * 이 비율보다 넓으면 그 대체 이미지로 보고 색 책등으로 바꾼다. [추측] 기준값 0.35는 실제 이미지 크기를 재 보지 않고 정한 값
 */
const PLACEHOLDER_PERCENT = 35;
export const PLACEHOLDER_RATIO = PLACEHOLDER_PERCENT / 100;

/** 이미지 하나를 불러온 결과 (화면 메모리에만, 저장 없음) */
export type SpineImageState = { kind: "loaded"; naturalWidth: number; naturalHeight: number } | { kind: "failed" };

/** 불러온 이미지가 진짜 책등이 아닌지 (크기를 모르면 진짜가 아니라고 본다) */
export function isPlaceholderSpine(naturalWidth: number, naturalHeight: number): boolean {
  if (naturalWidth <= 0 || naturalHeight <= 0) return true;
  return naturalWidth / naturalHeight > PLACEHOLDER_RATIO;
}

/** loading: 아직 불러오는 중(이미지는 숨기고 색으로 자리만), ok: 진짜 책등, fallback: 플레이스홀더·실패 → 색 책등 */
export function imageStatus(state: SpineImageState | undefined): "loading" | "ok" | "fallback" {
  if (state === undefined) return "loading";
  if (state.kind === "failed" || isPlaceholderSpine(state.naturalWidth, state.naturalHeight)) return "fallback";
  return "ok";
}

/** 이미지 비율 × 책등 높이 = 폭(px, 반올림). 하한·상한은 화면마다 따로 정한다 */
export function ratioWidth(naturalWidth: number, naturalHeight: number, height: number): number {
  return Math.round((naturalWidth / naturalHeight) * height);
}

/**
 * 책등 폭 상한(px) = 높이 × 플레이스홀더 기준 비율(0.35), 내림.
 * 이보다 넓은 이미지는 진짜 책등이 아니라고 보므로 폭도 여기까지 (정수 계산이라 소수 오차 없음)
 */
export function widthCapFor(height: number): number {
  return Math.floor((height * PLACEHOLDER_PERCENT) / 100);
}
