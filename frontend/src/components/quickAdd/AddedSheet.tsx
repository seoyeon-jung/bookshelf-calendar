import { Link } from "react-router-dom";
import { useElementWidth } from "../../hooks/useElementWidth";
import { recentShelfBooks } from "../../shelf/quickDone";
import { heightLevelOf, spineColorKey, spineColorVar, spineHeight } from "../../shelf/spineSize";
import { DEFAULT_SHELF_WIDTH, fitSpines } from "../../shelf/yearShelf";
import styles from "./AddedSheet.module.css";

/** 이번 방문에서 꽂은 책 한 권 (화면 표시용, 저장하지 않는다) */
export type AddedShelfBook = {
  userBookId: number;
  /** 책등 색. 연간 책장(서버 colorKey)과 같은 책이 같은 색이 되도록 bookId로 정한다 */
  bookId: number;
  /** 책등 높이(분량 단계)를 정하는 쪽수. 모르면 null */
  pages: number | null;
  title: string | null;
  /** 완독 시점 ("3월", "2026 언젠가") */
  finishedLabel: string;
};

type AddedSheetProps = {
  /** 최신순 */
  books: AddedShelfBook[];
  /** "2026 책장 보러 가기"의 연도 */
  year: number;
  /** 그 해 책장 주소 */
  shelfPath: string;
};

/**
 * "방금 꽂은 책" 나무 시트 (#60 시안): 권수 + 작은 선반 + "2026 책장 보러 가기".
 * 책등은 꽂은 순서대로 왼쪽부터 세운다. 높이·두께·"+N"은 연간 책장과 같은 규칙(spineHeight, fitSpines)이고,
 * 다 못 세우면 가장 최근 책만 세우고 왼쪽 끝에 "+N"을 둔다.
 * 선반 그림은 스크린리더에서 숨기고, 대신 제목·완독 시점 목록을 읽게 한다.
 */
export function AddedSheet({ books, year, shelfPath }: AddedSheetProps) {
  const [spinesRef, measured] = useElementWidth<HTMLDivElement>();
  const fit = fitSpines(books.length, measured || DEFAULT_SHELF_WIDTH);
  const shown = recentShelfBooks(books, fit.visible);

  return (
    <section className={styles.sheet} aria-labelledby="added-heading">
      <div className={styles.head}>
        <h2 className={styles.heading} id="added-heading">
          방금 꽂은 책 {books.length}권
        </h2>
        <p className={styles.hint}>계속 검색해서 이어 꽂을 수 있습니다</p>
      </div>

      <div className={styles.shelf} aria-hidden="true">
        <div ref={spinesRef} className={styles.spines}>
          {fit.hidden > 0 && <span className={styles.more}>+{fit.hidden}</span>}
          {shown.map((b) => (
            <span
              key={b.userBookId}
              className={styles.spine}
              style={{
                width: fit.width,
                height: spineHeight(heightLevelOf(b.pages)),
                backgroundColor: spineColorVar(spineColorKey(b.bookId)),
              }}
            />
          ))}
        </div>
        <div className={styles.board} />
      </div>

      <ul className={styles.srOnly}>
        {books.map((b) => (
          <li key={b.userBookId}>
            {b.title ?? "책 정보 없음"}, {b.finishedLabel} 완독
          </li>
        ))}
      </ul>

      <Link className={styles.cta} to={shelfPath}>
        {year} 책장 보러 가기
      </Link>
    </section>
  );
}
