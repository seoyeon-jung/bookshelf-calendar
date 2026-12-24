import { Link } from "react-router-dom";
import { recentShelfBooks } from "../../shelf/quickDone";
import { heightLevelOf, spineColorKey, spineColorVar, spineInkVar } from "../../shelf/spineSize";
import { lyingLength } from "../../shelf/yearShelf";
import styles from "./AddedSheet.module.css";

/** 이번 방문에서 꽂은 책 한 권 (화면 표시용, 저장하지 않는다) */
export type AddedShelfBook = {
  userBookId: number;
  /** 책 색. 연간 책장(서버 colorKey)과 같은 책이 같은 색이 되도록 bookId로 정한다 */
  bookId: number;
  /** 눕힌 책 길이(분량 단계)를 정하는 쪽수. 모르면 null */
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

/** 눕혀 보여 줄 권수. 나머지는 "외 N권" */
const SHOWN = 3;

/**
 * "방금 꽂은 책" 시트 (#109): 권수 + 눕힌 책 최근 3권 + "2026 책장 보러 가기".
 * 눕힌 책의 길이·색은 연간 책장(MonthStack)과 같은 규칙이고, 가장 최근 책이 맨 위에 놓인다.
 * 그림은 스크린리더에서 숨기고, 대신 제목·완독 시점 목록을 읽게 한다.
 */
export function AddedSheet({ books, year, shelfPath }: AddedSheetProps) {
  const shown = recentShelfBooks(books, SHOWN);
  const hidden = books.length - shown.length;

  return (
    <section className={styles.sheet} aria-labelledby="added-heading">
      <h2 className={styles.heading} id="added-heading">
        방금 꽂은 책 {books.length}권
      </h2>

      <div className={styles.shelf} aria-hidden="true">
        {shown.map((b) => {
          const color = spineColorKey(b.bookId);
          return (
            <span
              key={b.userBookId}
              className={styles.book}
              style={{
                width: `${lyingLength(heightLevelOf(b.pages))}%`,
                color: spineInkVar(color),
                backgroundColor: spineColorVar(color),
              }}
            >
              {b.title ?? "책 정보 없음"}
            </span>
          );
        })}
      </div>
      {hidden > 0 && (
        <p className={styles.more} aria-hidden="true">
          외 {hidden}권
        </p>
      )}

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
