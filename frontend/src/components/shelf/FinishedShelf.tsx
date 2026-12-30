import type { ShelfBook } from "../../api/yearShelf";
import type { useSpineImages } from "../../hooks/useSpineImages";
import { MonthSpine } from "./MonthSpine";
import styles from "./FinishedShelf.module.css";

type FinishedShelfProps = {
  books: ShelfBook[];
  images: ReturnType<typeof useSpineImages>;
  /** 누르면 제목과 예스24 링크가 있는 목록 시트를 연다 */
  onOpen: () => void;
};

/**
 * 월간 책장 아래의 '이달에 완독한 책' (#157): 그 달에 완독했지만 하루 기록이 없어 날짜에 꽂지 못한 책.
 * 많으면 아래 선반으로 넘겨 모두 보여 준다. 카드 전체가 버튼이다 (책마다 터치 영역 44px을 줄 수 없다)
 */
export function FinishedShelf({ books, images, onOpen }: FinishedShelfProps) {
  if (books.length === 0) return null;
  return (
    <button type="button" className={styles.card} aria-haspopup="dialog" onClick={onOpen}>
      <span className={styles.head}>
        <span className={styles.title}>이달에 완독한 책</span>
        <span className={styles.count}>{books.length}권</span>
      </span>
      <span className={styles.note}>하루 기록이 없어 날짜에 꽂지 않은 책입니다</span>
      <span className={styles.shelf}>
        {books.map((b) => (
          <MonthSpine key={b.userBookId} book={b} images={images} />
        ))}
      </span>
    </button>
  );
}
