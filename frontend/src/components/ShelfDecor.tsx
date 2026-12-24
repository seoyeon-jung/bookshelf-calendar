import styles from "./ShelfDecor.module.css";

export type DecorKind = "cat" | "plant" | "mug" | "lamp";

/** 소품 원래 크기(px). 높이를 바꾸면 폭은 같은 비율로 따라간다 */
const SIZE: Record<DecorKind, { width: number; height: number }> = {
  cat: { width: 62, height: 36 },
  plant: { width: 36, height: 52 },
  mug: { width: 34, height: 30 },
  lamp: { width: 38, height: 54 },
};

const SHAPES = {
  cat: (
    <>
      <path className={styles.cat} d="M6 36C2 22 12 12 28 13c4-1 8-2 11-3l1-8 6 5h5l6-5 1 11c1 8-2 13-6 15l2 8z" />
      <path className={styles.catTail} d="M7 36c-7-6-4-15 3-15" />
      <path className={styles.catFace} d="M43 15q2 2 4 0M50 15q2 2 4 0" />
    </>
  ),
  plant: (
    <>
      <path
        className={styles.leaf}
        d="M18 34C16 22 8 18 3 17c0 9 6 15 15 17zM18 34c0-14 6-22 13-26 3 12-3 22-13 26zM18 30C13 20 13 10 17 2c6 7 6 18 1 28z"
      />
      <path className={styles.pot} d="M8 34h20l-3 18H11z" />
      <path className={styles.pink} d="M20 34h8l-3 18h-6z" />
    </>
  ),
  mug: (
    <>
      <path className={styles.pink} d="M4 6h20v18a6 6 0 0 1-6 6h-8a6 6 0 0 1-6-6z" />
      <path className={styles.pinkDeep} d="M17 6h7v18a6 6 0 0 1-6 6h-2z" />
      <path className={styles.mugHandle} d="M24 11h3a4 4 0 0 1 0 10h-3" />
    </>
  ),
  lamp: (
    <>
      <path className={styles.shade} d="M10 4h18l8 22H2z" />
      <path className={styles.shadeDeep} d="M22 4h6l8 22H24z" />
      <path className={styles.lampPole} d="M19 26v24" />
      <path className={styles.cat} d="M8 54c0-4 5-5 11-5s11 1 11 5z" />
    </>
  ),
} as const;

type ShelfDecorProps = {
  kind: DecorKind;
  /** 화면에 그릴 높이(px). 없으면 원래 크기 */
  height?: number;
};

/** 책장 소품 (#105, 화면 공용). 책이 없는 자리에 두는 장식이라 스크린리더는 읽지 않는다 */
export function ShelfDecor({ kind, height }: ShelfDecorProps) {
  const size = SIZE[kind];
  const h = height ?? size.height;
  return (
    <svg
      className={styles.decor}
      width={(size.width * h) / size.height}
      height={h}
      viewBox={`0 0 ${size.width} ${size.height}`}
      aria-hidden="true"
    >
      {SHAPES[kind]}
    </svg>
  );
}
