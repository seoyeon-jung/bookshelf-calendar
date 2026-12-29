import type { DecorKind } from "../shelf/decor";

const files = import.meta.glob<string>("../assets/decor/*.svg", { eager: true, query: "?url", import: "default" });

/** 캐릭터·소품 그림 파일 주소. 화면(ShelfDecor)과 공유 이미지가 함께 쓴다 */
export function decorUrl(kind: DecorKind): string {
  return files[`../assets/decor/${kind}.svg`];
}
