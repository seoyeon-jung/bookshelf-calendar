import type { CSSProperties, ReactNode } from "react";
import type { Depth } from "../shelf/bookCase";
import styles from "./CaseCell.module.css";

type CaseCellProps = {
  depth: Depth;
  className?: string;
  style?: CSSProperties;
  children?: ReactNode;
};

/**
 * 책가도 책장의 한 칸 (#141). 천장·벽·바닥을 테두리로 그린다:
 * 두께가 다른 테두리는 모서리에서 비스듬히 만나므로 안으로 들어간 상자처럼 보인다.
 */
export function CaseCell({ depth, className = "", style, children }: CaseCellProps) {
  return (
    <span className={`${styles.cell} ${className}`} style={style}>
      <span
        className={styles.inside}
        style={{ borderWidth: `${depth.top}px ${depth.right}px ${depth.bottom}px ${depth.left}px` }}
      />
      {children}
    </span>
  );
}
