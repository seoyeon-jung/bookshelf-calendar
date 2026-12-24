import type { ReadingBook, ShelfBook } from "../../api/yearShelf";
import { spineColorVar, spineInkVar } from "../../shelf/spineSize";
import { lyingLength, type YearDecorKind } from "../../shelf/yearShelf";
import { ShelfDecor } from "../ShelfDecor";
import styles from "./MonthStack.module.css";

type MonthStackProps = {
  /** 화면에 보이는 이름 ("3월", "언젠가") */
  label: string;
  /** 스크린리더용 이름 */
  name: string;
  books: ShelfBook[];
  /** 더미 위에 책갈피를 꽂아 두는 지금 읽는 책 (12월만) */
  reading?: ReadingBook[];
  /** 책이 없는 달에 놓을 소품 */
  decor?: YearDecorKind;
  /** 가장 많이 읽은 달 */
  highlighted?: boolean;
  /** 선반 하나를 통째로 쓴다. 책은 두 줄로 쌓는다 (달 모름) */
  wide?: boolean;
  /** 이 달의 책 목록 시트가 열려 있다 */
  selected: boolean;
  onOpen: () => void;
};

/**
 * 한 달치 책을 눕혀 쌓은 더미 (#107). 모든 책의 제목을 쓰고 "+N"으로 숨기지 않는다 (책이 많으면 책장이 길어진다).
 * 더미 전체가 버튼이고, 누르면 전체 제목과 예스24 링크가 있는 목록 시트가 열린다 (#61).
 */
export function MonthStack({
  label,
  name,
  books,
  reading = [],
  decor,
  highlighted = false,
  wide = false,
  selected,
  onOpen,
}: MonthStackProps) {
  const empty = books.length === 0 && reading.length === 0;
  const countText = [
    books.length > 0 ? `완독 ${books.length}권` : null,
    reading.length > 0 ? `지금 읽는 책 ${reading.length}권` : null,
  ]
    .filter(Boolean)
    .join(", ");

  return (
    <button
      type="button"
      className={`${styles.month} ${wide ? styles.wide : ""} ${selected ? styles.selected : ""}`}
      aria-label={`${name}, ${countText || "책 없음"}`}
      aria-haspopup={empty ? undefined : "dialog"}
      disabled={empty}
      onClick={onOpen}
    >
      <span className={styles.head}>
        <span className={`${styles.label} ${highlighted ? styles.most : ""}`}>{label}</span>
        {books.length > 0 && <span className={styles.count}>{books.length}권</span>}
      </span>
      {decor && (
        <span className={styles.decor}>
          <ShelfDecor kind={decor} />
        </span>
      )}
      <span className={styles.stack}>
        {reading.map((b) => (
          <Book key={`reading-${b.userBookId}`} book={b} reading />
        ))}
        {books.map((b) => (
          <Book key={b.userBookId} book={b} />
        ))}
      </span>
    </button>
  );
}

/** 눕힌 책 한 권. 책 정보를 못 불러왔거나 불러오는 중이어도 색 책은 그린다 */
function Book({ book, reading = false }: { book: ReadingBook; reading?: boolean }) {
  return (
    <span
      className={styles.book}
      style={{
        width: `${lyingLength(book.heightLevel)}%`,
        color: spineInkVar(book.color),
        backgroundColor: spineColorVar(book.color),
      }}
    >
      <span className={styles.title}>{book.title}</span>
      {book.cycleNo >= 2 && <span className={styles.reread}>{book.cycleNo}회독</span>}
      {reading && <span className={styles.bookmark} />}
    </span>
  );
}
