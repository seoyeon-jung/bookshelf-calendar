import type { BookSearchAttribution } from "../api/books";
import styles from "./Attribution.module.css";

/** 목록 하단 출처 표기. 문구와 링크는 서버 응답의 attribution을 그대로 쓴다 (YES24 약관 제6조 ③) */
export function Attribution({ attribution }: { attribution: BookSearchAttribution }) {
  return (
    <p className={styles.attribution}>
      <a
        className={styles.link}
        href={attribution.url}
        target="_blank"
        rel="noopener noreferrer"
      >
        {attribution.text}
      </a>
    </p>
  );
}
