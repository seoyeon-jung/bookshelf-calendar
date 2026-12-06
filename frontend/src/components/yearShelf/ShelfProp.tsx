import type { PropKind } from "../../shelf/yearShelf";
import styles from "./ShelfProp.module.css";

/** 책이 없는 달 선반의 소품 (CSS로만 그린 장식) */
export function ShelfProp({ kind }: { kind: PropKind }) {
  return <span aria-hidden="true" className={`${styles.prop} ${styles[kind]}`} />;
}
