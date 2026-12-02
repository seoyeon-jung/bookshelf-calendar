import type { MyBookItem } from "../../api/myBooks";
import { spineColorKey } from "../../shelf/spineSize";
import { MiniSpine } from "./Spine";
import styles from "./ReadingNowCard.module.css";

type ReadingNowCardProps = {
  /** READING 상태의 책 (서재 목록 응답의 items) */
  items: MyBookItem[];
  limit: number;
};

/** 지금 펼쳐둔 책: N권 / 10권, 2회독 이상이면 배지 */
export function ReadingNowCard({ items, limit }: ReadingNowCardProps) {
  return (
    <section className={styles.card} aria-labelledby="reading-now-title">
      <div className={styles.head}>
        <h2 id="reading-now-title" className={styles.title}>
          지금 펼쳐둔 책
        </h2>
        <span className={styles.count}>
          {items.length}권 / {limit}권
        </span>
      </div>
      {items.length === 0 ? (
        <p className={styles.empty}>지금 펼쳐둔 책이 없습니다.</p>
      ) : (
        <ul className={styles.list}>
          {items.map((item) => {
            const cycleNo = item.currentCycle?.cycleNo ?? 1;
            return (
              <li key={item.userBookId} className={styles.item}>
                <MiniSpine color={spineColorKey(item.userBookId)} reread={cycleNo >= 2} />
                <span className={styles.bookTitle}>{item.bookInfo?.title ?? "책 정보 없음"}</span>
                {cycleNo >= 2 && <span className={styles.badge}>{cycleNo}회독</span>}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
