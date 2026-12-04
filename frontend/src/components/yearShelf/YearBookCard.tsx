import type { ReadingBook, ShelfBook } from "../../api/yearShelf";
import { yearFinishedLabel } from "../../shelf/yearShelf";
import { MiniSpine } from "../shelf/Spine";
import styles from "./YearBookCard.module.css";

type YearBookCardProps = {
  id: string;
  /** 카드 제목 ("3월"). null이면 제목 없이 권수만 (달 모름 선반은 이름을 표시하지 않는다) */
  title: string | null;
  books: ShelfBook[];
  reading?: ReadingBook[];
};

const FALLBACK_TITLE = "도서 정보를 불러오지 못했습니다";

/** 선반 아래 카드: 그 선반에 꽂힌 책 목록 (제목, 완독 시점, 회독, 예스24 링크). 출처는 화면 하단에 한 번 */
export function YearBookCard({ id, title, books, reading = [] }: YearBookCardProps) {
  return (
    <section id={id} className={styles.card} aria-live="polite">
      <div className={styles.head}>
        {title && <h2 className={styles.title}>{title}</h2>}
        {books.length > 0 && <span className={styles.count}>{books.length}권을 완독했습니다</span>}
      </div>
      {books.length > 0 && (
        <ul className={styles.list}>
          {books.map((b) => (
            <li key={`${b.userBookId}-${b.cycleNo}`} className={styles.item}>
              <MiniSpine color={b.color} reread={b.cycleNo >= 2} />
              <div className={styles.body}>
                <span className={styles.bookTitle}>{b.title ?? FALLBACK_TITLE}</span>
                <span className={styles.sub}>{yearFinishedLabel(b.finishedAt, b.finishedPrecision)}</span>
              </div>
              {b.cycleNo >= 2 && <span className={styles.badge}>{b.cycleNo}회독</span>}
              {b.detailUrl && (
                <a className={styles.link} href={b.detailUrl} target="_blank" rel="noopener noreferrer">
                  예스24에서 보기
                </a>
              )}
            </li>
          ))}
        </ul>
      )}
      {reading.length > 0 && (
        <>
          <h3 className={styles.subTitle}>지금 읽는 책 {reading.length}권</h3>
          <ul className={styles.list}>
            {reading.map((b) => (
              <li key={`${b.userBookId}-${b.cycleNo}`} className={styles.item}>
                <MiniSpine color={b.color} reread={b.cycleNo >= 2} />
                <div className={styles.body}>
                  <span className={styles.bookTitle}>{b.title ?? FALLBACK_TITLE}</span>
                </div>
                {b.cycleNo >= 2 && <span className={styles.badge}>{b.cycleNo}회독</span>}
                {b.detailUrl && (
                  <a className={styles.link} href={b.detailUrl} target="_blank" rel="noopener noreferrer">
                    예스24에서 보기
                  </a>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
