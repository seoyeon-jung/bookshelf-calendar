import { spineColorVar } from "../../shelf/spineSize";
import styles from "./Spine.module.css";

/** 카드 목록 앞에 붙는 작은 책 (책장처럼 눕힌 모양, #106) */
export function MiniSpine({ color, reread }: { color: string; reread: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={`${styles.mini} ${reread ? styles.reread : ""}`}
      style={{ backgroundColor: spineColorVar(color) }}
    />
  );
}
