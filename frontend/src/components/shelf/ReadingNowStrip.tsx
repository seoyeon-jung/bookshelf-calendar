import type { MyBookItem } from "../../api/myBooks";
import { readingPreview } from "../../shelf/monthShelf";
import { readingNowLine } from "../../shelf/sheet";
import { MiniSpine } from "./Spine";
import styles from "./ReadingNowStrip.module.css";

type ReadingNowStripProps = {
  /** READING 상태의 책 (서재 목록 응답의 items. 시트와 같은 응답) */
  items: MyBookItem[];
  limit: number;
  /** userBookId → 책등 색 키 (이번 달 선반과 같은 색) */
  colorOf: (userBookId: number) => string;
  /** 카드를 누르면 펼쳐둔 책 시트(예스24 링크·출처)를 연다 */
  onOpen: () => void;
};

/** 첫 화면의 "지금 펼쳐둔 책" 카드 (#75, 시안 Main): 작은 책 + 제목 한 줄씩(제목이 잘리지 않게, #106), 4권까지 + "+N권" */
export function ReadingNowStrip({ items, limit, colorOf, onOpen }: ReadingNowStripProps) {
  const { shown, more } = readingPreview(items);
  return (
    <button
      type="button"
      className={styles.card}
      aria-haspopup="dialog"
      aria-label={readingNowLine(items.length, limit).label}
      onClick={onOpen}
    >
      <span className={styles.head}>
        <span className={styles.title}>지금 펼쳐둔 책</span>
        <span className={styles.count}>
          {items.length}권 / {limit}권
        </span>
      </span>
      {items.length === 0 ? (
        <span className={styles.empty}>지금 펼쳐둔 책이 없습니다.</span>
      ) : (
        <span className={styles.grid}>
          {shown.map((item) => {
            const cycleNo = item.currentCycle?.cycleNo ?? 1;
            return (
              <span key={item.userBookId} className={styles.item}>
                <MiniSpine color={colorOf(item.userBookId)} reread={cycleNo >= 2} />
                <span className={styles.bookTitle}>{item.bookInfo?.title ?? "책 정보 없음"}</span>
                {cycleNo >= 2 && <span className={styles.badge}>{cycleNo}회독</span>}
              </span>
            );
          })}
          {more > 0 && <span className={styles.more}>+{more}권</span>}
        </span>
      )}
    </button>
  );
}
