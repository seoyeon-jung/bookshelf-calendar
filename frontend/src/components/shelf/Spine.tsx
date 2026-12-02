import type { CalendarSpine } from "../../api/calendar";
import { spineColorVar, spineHeight, spineWidth } from "../../shelf/spineSize";
import styles from "./Spine.module.css";

/**
 * 선반에 꽂히는 책등. 두께는 flex-basis로 주고 flex-shrink로 줄어들게 해서,
 * 한 칸에 책이 많으면 두께 비율을 유지한 채 칸 너비에 맞춰 줄어든다 (최소 2px, CSS).
 */
export function Spine({ spine }: { spine: CalendarSpine }) {
  return (
    <span
      className={`${styles.spine} ${spine.cycleNo >= 2 ? styles.reread : ""}`}
      style={{
        flexBasis: spineWidth(spine.pagesRead, spine.heightLevel),
        height: spineHeight(spine.heightLevel),
        backgroundColor: spineColorVar(spine.color),
      }}
    />
  );
}

/** 카드 목록 앞에 붙는 작은 책등 */
export function MiniSpine({ color, reread }: { color: string; reread: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={`${styles.mini} ${reread ? styles.reread : ""}`}
      style={{ backgroundColor: spineColorVar(color) }}
    />
  );
}
