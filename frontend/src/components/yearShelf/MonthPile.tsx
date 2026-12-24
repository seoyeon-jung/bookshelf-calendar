import type { YearShelfMonth } from "../../api/yearShelf";
import { spineColorVar } from "../../shelf/spineSize";
import { PILE_HEIGHT, pileBook } from "../../shelf/yearShelf";
import styles from "./MonthPile.module.css";

/** 흰 카드에 묻히지 않게 테두리를 두르는 흰 책 (tokens.css의 --spine-6) */
const WHITE_SPINE = "spine-6";

type MonthPileProps = {
  months: YearShelfMonth[];
  mostReadMonths: number[];
};

/** 달마다 몇 권 읽었는지 한눈에 보는 카드 (#107): 열두 달의 작은 책 더미. 책 색은 아래 책장과 같다 */
export function MonthPile({ months, mostReadMonths }: MonthPileProps) {
  const { height, gap } = pileBook(Math.max(...months.map((m) => m.books.length)));
  return (
    <ul className={styles.card} aria-label="달마다 읽은 권수">
      {months.map(({ month, books }) => (
        <li key={month} className={`${styles.month} ${mostReadMonths.includes(month) ? styles.most : ""}`}>
          <span className={styles.srOnly}>
            {month}월 {books.length}권
          </span>
          <span className={styles.pile} style={{ height: PILE_HEIGHT + 18 }} aria-hidden="true">
            <span className={styles.count}>{books.length > 0 && books.length}</span>
            {[...books].reverse().map((b) => (
              <span
                key={b.userBookId}
                className={`${styles.book} ${b.color === WHITE_SPINE ? styles.white : ""}`}
                style={{ height, marginTop: gap, backgroundColor: spineColorVar(b.color) }}
              />
            ))}
          </span>
          <span className={styles.label} aria-hidden="true">
            {month}
          </span>
        </li>
      ))}
    </ul>
  );
}
