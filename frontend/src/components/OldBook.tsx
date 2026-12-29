import { labelInset, titleBox, TITLE_COLUMN } from "../shelf/dayBooks";
import { spineColorVar } from "../shelf/spineSize";
import styles from "./OldBook.module.css";

type OldBookProps = {
  title: string | null;
  /** 책등 색 토큰 키 ("spine-3") */
  color: string;
  width: number;
  height: number;
  /** 2회독 이상: 위쪽 띠를 금색으로 */
  reread?: boolean;
};

/**
 * 세워 꽂은 옛 책 (#141): 천 표지를 실로 묶고, 제목은 종이(제첨)에 세로로 쓴다.
 * 종이에 쓰므로 책 색과 상관없이 제목이 읽힌다. 제목을 모르면 종이 없이 색 책만 그린다.
 */
export function OldBook({ title, color, width, height, reread = false }: OldBookProps) {
  const inset = labelInset(width);
  const box = titleBox(title ?? "", width, height);
  return (
    <span className={`${styles.book} ${reread ? styles.reread : ""}`} style={{ width, height, backgroundColor: spineColorVar(color) }}>
      {title !== null && (
        <span className={styles.label} style={{ marginInline: inset }}>
          <span className={`${styles.title} ${box.columns === 1 ? styles.single : ""}`} style={{ width: box.columns * TITLE_COLUMN, maxHeight: box.height }}>
            {title}
          </span>
        </span>
      )}
    </span>
  );
}
