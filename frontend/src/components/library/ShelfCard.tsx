import { miniSpines } from "../../shelf/library";
import styles from "./ShelfCard.module.css";

type ShelfCardProps = {
  label: string;
  /** 책 색 키 ("spine-1" ~ "spine-6"), 선반 순서대로 */
  colors: string[];
  open: boolean;
  /** 펼쳐지는 선반의 id */
  controls: string;
  onToggle: () => void;
};

/**
 * 서재 아래쪽의 작은 책장 한 칸 (#135). 이름·권수와 작은 책을 보여 주고, 누르면 아래에 선반이 펼쳐진다.
 * 작은 책은 장식이라 스크린리더는 이름·권수와 펼침 여부만 읽는다
 */
export function ShelfCard({ label, colors, open, controls, onToggle }: ShelfCardProps) {
  return (
    <button
      type="button"
      className={styles.card}
      aria-expanded={open}
      aria-controls={open ? controls : undefined}
      aria-label={`${label}, ${colors.length}권`}
      onClick={onToggle}
    >
      <span className={styles.head}>
        <span>{label}</span>
        <span className={styles.count}>{colors.length}</span>
        <svg className={styles.arrow} width="12" height="8" viewBox="0 0 12 8" aria-hidden="true">
          <path d="M1.5 1.5 6 6l4.5-4.5" />
        </svg>
      </span>
      <span className={styles.shelf} aria-hidden="true">
        {miniSpines(colors).map((s, i) => (
          <span
            key={i}
            className={styles.spine}
            style={{ width: s.width, height: s.height, backgroundColor: `var(--${s.color})` }}
          />
        ))}
      </span>
    </button>
  );
}
