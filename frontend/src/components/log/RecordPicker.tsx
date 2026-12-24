import { Link } from "react-router-dom";
import type { MyBookItem } from "../../api/myBooks";
import { addLogPath, isLoggedOn, type LoggedSpine } from "../../shelf/logForm";
import { BookCover } from "../BookCover";
import styles from "./RecordPicker.module.css";

type RecordPickerProps = {
  /** 지금 읽는 책 */
  books: readonly MyBookItem[];
  /** 고른 날의 기록. 이미 꽂은 책은 고를 수 없다 */
  spines: readonly LoggedSpine[];
  /** 이미 꽂은 책을 목록에서 뺀다 (그날 기록이 바로 위에 보이는 날짜 시트) */
  hideLogged?: boolean;
  date: string;
  today: string;
  onPick: (book: MyBookItem) => void;
  /** "다른 책 찾기"로 기록 화면에 갈 때 (팝업 닫기) */
  onLeave?: () => void;
};

/** 기록할 책 고르기 (#109): 지금 읽는 책 목록 + 검색·여러 권은 기록 화면(/add)으로 */
export function RecordPicker({ books, spines, hideLogged = false, date, today, onPick, onLeave }: RecordPickerProps) {
  const rows = books
    .map((book) => ({ book, logged: isLoggedOn(spines, book.userBookId, book.currentCycle?.cycleNo) }))
    .filter((row) => !(hideLogged && row.logged));
  return (
    <>
      {rows.length > 0 && (
        <ul className={styles.list}>
          {rows.map(({ book, logged }) => (
            <li key={book.userBookId} className={styles.item}>
              <button type="button" className={styles.pick} disabled={logged} onClick={() => onPick(book)}>
                <BookCover coverUrl={book.bookInfo?.coverUrl ?? null} color={book.color} />
                <span className={styles.body}>
                  <span className={styles.title}>{book.bookInfo?.title ?? "도서 정보를 불러오지 못했습니다"}</span>
                  {logged ? (
                    <span className={styles.logged}>꽂음</span>
                  ) : (
                    book.bookInfo?.author && <span className={styles.author}>{book.bookInfo.author}</span>
                  )}
                </span>
              </button>
              {book.detailUrl && (
                <a className={styles.link} href={book.detailUrl} target="_blank" rel="noopener noreferrer">
                  예스24에서 보기
                </a>
              )}
            </li>
          ))}
        </ul>
      )}
      {books.length === 0 && <p className={styles.empty}>지금 읽는 책이 없습니다. 책을 찾아 꽂아 보세요.</p>}
      <Link className={styles.find} to={addLogPath("/", date, today)} onClick={onLeave}>
        다른 책 찾기 · 여러 권 기록
      </Link>
    </>
  );
}
