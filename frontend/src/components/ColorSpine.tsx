import { LINE_HEIGHT, PUBLISHER, spineTitle, titleRoom } from "../shelf/colorSpine";
import { spineColorVar, spineInkVar } from "../shelf/spineSize";
import styles from "./ColorSpine.module.css";

type ColorSpineProps = {
  /** 도서 정보 조회에 실패하면 null (제목 없이 그린다) */
  title: string | null;
  /** 책 색 토큰 키 ("spine-3") */
  color: string;
  width: number;
  height: number;
  /** 2회독 이상: 위쪽 금색 띠 */
  reread?: boolean;
};

/**
 * 책등 이미지가 없는 책 (#155): 요즘 책등처럼 색 바탕에 제목을 세로로 쓰고, 아래에 출판사 자리를 둔다.
 * 실제 책등 이미지와 나란히 꽂힌다. 책 이름은 감싼 버튼이 여는 목록에 있으므로 장식이다
 */
export function ColorSpine({ title, color, width, height, reread = false }: ColorSpineProps) {
  const text = title === null ? null : spineTitle(title, width, height);
  return (
    <span
      className={`${styles.spine} ${reread ? styles.reread : ""}`}
      style={{ width, height, color: spineInkVar(color), backgroundColor: spineColorVar(color) }}
    >
      {text && (
        <span
          className={`${styles.title} ${text.lines === 1 ? styles.single : ""}`}
          style={{ fontSize: text.fontSize, height: titleRoom(height), maxWidth: `${text.lines * LINE_HEIGHT}em` }}
        >
          {title}
        </span>
      )}
      <span className={styles.publisher} style={{ height: `${PUBLISHER * 100}%` }} />
    </span>
  );
}
