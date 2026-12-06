import { useState, type ReactNode } from "react";
import styles from "./BookCard.module.css";

const SPINE_COLORS = 6;

type BookCardProps = {
  /** null이면 도서 정보가 없는 책: fallbackText를 제목 자리에 보여 준다 */
  title: string | null;
  author: string | null;
  coverUrl: string | null;
  /** 예스24 상품 상세 링크. null이면(CUSTOM 책) 링크를 만들지 않는다 */
  detailUrl: string | null;
  /** 표지가 없을 때 책등 색을 고르는 값 (itemId 등) */
  colorSeed: number;
  fallbackText?: string;
  /** 서재 상태·회독 같은 사용자 기록 */
  children?: ReactNode;
};

/** 책 카드: 표지, 제목, 저자, 예스24 상세 링크(새 탭) */
export function BookCard({
  title,
  author,
  coverUrl,
  detailUrl,
  colorSeed,
  fallbackText = "책 정보 없음",
  children,
}: BookCardProps) {
  // 표지 URL이 있어도 불러오기에 실패하면 대체 박스로 바꾼다
  const [coverFailed, setCoverFailed] = useState(false);
  const spine = `var(--spine-${(Math.abs(colorSeed) % SPINE_COLORS) + 1})`;

  return (
    <article className={styles.card}>
      {coverUrl && !coverFailed ? (
        <img
          className={styles.cover}
          src={coverUrl}
          alt=""
          loading="lazy"
          onError={() => setCoverFailed(true)}
        />
      ) : (
        <div className={styles.cover} style={{ background: spine }} aria-hidden="true" />
      )}
      <div className={styles.body}>
        {title ? (
          <h3 className={styles.title}>{title}</h3>
        ) : (
          <p className={styles.fallback}>{fallbackText}</p>
        )}
        {author && <p className={styles.author}>{author}</p>}
        {children}
        {detailUrl && (
          <a
            className={styles.link}
            href={detailUrl}
            target="_blank"
            rel="noopener noreferrer"
          >
            예스24에서 보기
          </a>
        )}
      </div>
    </article>
  );
}
