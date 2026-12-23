import { useState } from "react";
import { spineColorVar } from "../shelf/spineSize";
import styles from "./BookCover.module.css";

type BookCoverProps = {
  /** 예스24 표지 주소. 없으면 null */
  coverUrl: string | null;
  /** 표지가 없을 때 보일 책 색 ("spine-1" ~ "spine-6"). 책장의 책과 같은 색 */
  color: string;
  /** 크기를 바꿀 때 */
  className?: string;
};

/**
 * 책 표지 (#117). 표지가 없거나 불러오지 못하면 같은 크기의 색 책을 보여 준다.
 * 불러오는 동안에도 색이 먼저 보이고 크기가 정해져 있어 줄이 흔들리지 않는다. 제목이 옆에 있어 스크린리더는 읽지 않는다
 */
export function BookCover({ coverUrl, color, className = "" }: BookCoverProps) {
  const [failed, setFailed] = useState(false);
  const classes = `${styles.cover} ${className}`;
  const style = { backgroundColor: spineColorVar(color) };
  if (coverUrl === null || failed) return <span className={classes} style={style} aria-hidden="true" />;
  return <img className={classes} style={style} src={coverUrl} alt="" loading="lazy" onError={() => setFailed(true)} />;
}
