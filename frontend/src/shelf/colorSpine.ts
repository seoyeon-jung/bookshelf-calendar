/**
 * 책등 이미지가 없는 책의 제목 자리 계산 (#155): 월간 책장과 올해 책장이 함께 쓴다.
 * (Node 확인 스크립트에서도 import하므로 다른 파일을 import하지 않는다)
 */

/** 글자 크기(px). 책 폭에 맞춰 정하고, 제목이 길면 최소 크기까지 줄인다 */
const FONT = { min: 9, max: 13 };
/** 책 폭에서 글자가 차지하는 비율 */
const FONT_PER_WIDTH = 0.7;
/** 한 줄의 폭 = 글자 크기 × 이 값. ColorSpine.module.css의 line-height와 같다 */
export const LINE_HEIGHT = 1.15;
/** 위쪽 여백과 아래쪽 출판사 자리(책 높이의 비율). ColorSpine.module.css와 같다 */
const TOP = 6;
export const PUBLISHER = 0.14;

/** 제목이 쓰이는 높이(px) */
export function titleRoom(height: number): number {
  return Math.floor(height * (1 - PUBLISHER)) - TOP - 3;
}

/** 세로 제목의 글자 크기와 줄 수. 한 줄에 다 들어가는 가장 큰 글자, 안 되면 두 줄, 그래도 넘치면 말줄임 */
export function spineTitle(title: string, width: number, height: number): { fontSize: number; lines: 1 | 2 } {
  const length = Array.from(title).length;
  const room = titleRoom(height);
  const largest = Math.min(FONT.max, Math.max(FONT.min, Math.floor(width * FONT_PER_WIDTH)));
  for (let fontSize = largest; fontSize >= FONT.min; fontSize--) {
    if (length * fontSize <= room) return { fontSize, lines: 1 };
  }
  // 두 줄이 책 폭에 온전히 들어가는 가장 큰 글자
  for (let fontSize = largest; fontSize >= FONT.min; fontSize--) {
    if (2 * fontSize * LINE_HEIGHT <= width - 2) return { fontSize, lines: 2 };
  }
  return { fontSize: FONT.min, lines: 1 };
}
