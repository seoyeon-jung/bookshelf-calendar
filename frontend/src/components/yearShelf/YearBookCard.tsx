import type { ReadingBook, ShelfBook } from "../../api/yearShelf";
import { yearFinishedLabel } from "../../shelf/yearShelf";
import { MiniSpine } from "../shelf/Spine";
import styles from "./YearBookCard.module.css";

type YearBookCardProps = {
  books: ShelfBook[];
  reading?: ReadingBook[];
};

const FALLBACK_TITLE = "도서 정보를 불러오지 못했습니다";

/** 제목 자리 글자. #98 점진 로딩으로 아직 채우는 중이면 "불러오는 중…" */
const titleOf = (b: { title: string | null; bookInfoUnavailableReason: string | null }) =>
  b.title ?? (b.bookInfoUnavailableReason === "PENDING" ? "불러오는 중…" : FALLBACK_TITLE);

/**
 * 선반을 누르면 열리는 바텀 시트(#61)의 내용: 그 선반에 꽂힌 책 목록 (제목, 완독 시점, 회독, 예스24 링크).
 * 제목("3월")은 시트 머리에 있다. 출처는 시트 하단에 부모가 둔다
 */
export function YearBookCard({ books, reading = [] }: YearBookCardProps) {
  return (
    <div>
      {books.length > 0 && <p className={styles.count}>{books.length}권을 완독했습니다</p>}
      {books.length > 0 && (
        <ul className={styles.list}>
          {books.map((b) => (
            <li key={`${b.userBookId}-${b.cycleNo}`} className={styles.item}>
              <MiniSpine color={b.color} reread={b.cycleNo >= 2} />
              <div className={styles.body}>
                <span className={styles.bookTitle}>{titleOf(b)}</span>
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
                  <span className={styles.bookTitle}>{titleOf(b)}</span>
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
    </div>
  );
}
