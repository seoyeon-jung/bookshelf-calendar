import { DECOR_SIZE, isCharacter, type DecorKind } from "../shelf/decor";
import { decorUrl } from "./decorImages";
import styles from "./ShelfDecor.module.css";

type ShelfDecorProps = {
  kind: DecorKind;
  /** 화면에 그릴 높이(px). 폭은 같은 비율로 따라간다. 없으면 원래 크기 */
  height?: number;
};

/** 책장의 전통 캐릭터·문방구 (#105, #141, 화면 공용). 장식이라 스크린리더는 읽지 않는다 */
export function ShelfDecor({ kind, height }: ShelfDecorProps) {
  const size = DECOR_SIZE[kind];
  const h = height ?? size.height;
  return (
    <img
      className={`${styles.decor} ${isCharacter(kind) ? styles.character : ""}`}
      src={decorUrl(kind)}
      width={(size.width * h) / size.height}
      height={h}
      alt=""
      draggable={false}
    />
  );
}
