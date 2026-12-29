import type { ReactNode } from "react";
import { spineColorKey } from "../../shelf/spineSize";
import { BookCover } from "../BookCover";
import styles from "./QuickAddResult.module.css";

type QuickAddResultProps = {
  title: string | null;
  author: string | null;
  /** 예스24 표지. 없거나 실패하면 색 책 */
  coverUrl: string | null;
  /** 예스24 상품 상세 링크 (책마다 출처 링크) */
  detailUrl: string;
  /** 표지가 없을 때 책 색을 고르는 값 (BookCard와 같은 규칙: itemId) */
  itemId: number;
  /** 고른 책 한 권만 보일 때: 흰 카드 + 강조색 테두리 */
  selected?: boolean;
  /** 오른쪽 상태 버튼 ("선택" / "꽂기" / "꽂았습니다"). 없으면 비워 둔다 */
  action?: ReactNode;
  /** 책별 오류 등 카드 아래쪽에 붙는 내용 */
  children?: ReactNode;
};

/**
 * 빠른 등록 결과 한 줄 (#109): 표지 + 제목·저자·예스24 링크 + 오른쪽 상태 버튼. 목록의 흰 상자는 YearAddPage가 그린다.
 * 다른 화면이 쓰는 BookCard 모양을 바꾸지 않으려고 이 화면 전용으로 둔다.
 */
export function QuickAddResult({
  title,
  author,
  coverUrl,
  detailUrl,
  itemId,
  selected = false,
  action,
  children,
}: QuickAddResultProps) {
  return (
    <article className={`${styles.card} ${selected ? styles.selected : ""}`}>
      <div className={styles.row}>
        <BookCover coverUrl={coverUrl} color={spineColorKey(itemId)} className={styles.cover} />
        <div className={styles.body}>
          {title ? (
            <h3 className={styles.title}>{title}</h3>
          ) : (
            <p className={styles.fallback}>책 정보 없음</p>
          )}
          {author && <p className={styles.author}>{author}</p>}
          <a className={styles.link} href={detailUrl} target="_blank" rel="noopener noreferrer">
            예스24에서 보기
          </a>
        </div>
        {action}
      </div>
      {children}
    </article>
  );
}
