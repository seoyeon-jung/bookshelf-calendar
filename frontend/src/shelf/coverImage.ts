/**
 * 책장에 꽂는 앞표지의 크기와 판정 (#153): 월간 책장과 올해 책장이 같은 규칙을 쓴다.
 * (Node 확인 스크립트에서도 import하므로 다른 파일을 import하지 않는다)
 */

/** 표지 폭/높이. 예스24 표지에서 흔한 270 × 400과 같다 (약 2:3) */
export const COVER_RATIO = 270 / 400;

export function coverHeight(width: number): number {
  return Math.round(width / COVER_RATIO);
}

/** 예스24 '이미지 준비중' 그림의 크기(px). 실제 표지에도 이 크기가 있어 크기만으로는 정하지 않는다 */
const PLACEHOLDER_SIZE = { width: 280, height: 400 };

/** 픽셀까지 확인해 볼 그림인지. 대부분의 표지는 여기서 걸러져 canvas를 쓰지 않는다 */
export function maybePlaceholderCover(naturalWidth: number, naturalHeight: number): boolean {
  return naturalWidth === PLACEHOLDER_SIZE.width && naturalHeight === PLACEHOLDER_SIZE.height;
}

/**
 * '이미지 준비중' 그림인지: 흰 바탕에 연한 회색 글자뿐이다. 색이나 진한 글자가 조금이라도 있으면 진짜 표지로 본다
 * @param rgba canvas getImageData의 값 (한 픽셀 = 4칸)
 */
export function isPlaceholderCover(rgba: ArrayLike<number>): boolean {
  if (rgba.length === 0) return false;
  let white = 0;
  let gray = 0;
  for (let i = 0; i < rgba.length; i += 4) {
    const max = Math.max(rgba[i], rgba[i + 1], rgba[i + 2]);
    const min = Math.min(rgba[i], rgba[i + 1], rgba[i + 2]);
    if (min < 170 || max - min > 16) return false;
    if (min >= 245) white++;
    else gray++;
  }
  // 회색 글자가 전혀 없는 새하얀 그림은 '준비중' 그림이 아니다
  return gray > 0 && white / (white + gray) > 0.85;
}
