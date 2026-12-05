import type { MyBookItem } from "../../api/myBooks";
import { useElementWidth } from "../../hooks/useElementWidth";
import {
  DEFAULT_ROW_WIDTH,
  LIBRARY_SPINE_GAP,
  emptyShelfText,
  libraryShelfName,
  spineFace,
  spineLabel,
  splitRows,
  type LibraryShelf as Shelf,
} from "../../shelf/library";
import { LibrarySpine } from "./LibrarySpine";
import styles from "./LibraryShelf.module.css";

/** 선반 줄의 좌우 안쪽 여백(px). CSS .row padding-inline과 같다 */
const ROW_PADDING = 4;

type LibraryShelfProps = {
  shelf: Shelf<MyBookItem>;
  selectedId: number | null;
  onOpen: (book: MyBookItem) => void;
};

/**
 * 서재의 상태 선반 하나 (#77): 이름·권수 + 나무 틀 안의 선반 줄들.
 * 책등은 판형대로 폭이 달라서, 틀의 실제 너비(ResizeObserver, 못 재면 390px 기준값)에 맞춰 넘치면 다음 줄로 넘긴다.
 */
export function LibraryShelf({ shelf, selectedId, onOpen }: LibraryShelfProps) {
  const [frameRef, measured] = useElementWidth<HTMLDivElement>();
  const rowWidth = measured ? measured - ROW_PADDING * 2 : DEFAULT_ROW_WIDTH;
  const faces = shelf.books.map((book) => ({ book, face: spineFace(book) }));
  const rows = splitRows(faces, (f) => f.face.width, rowWidth, LIBRARY_SPINE_GAP);
  const headingId = `library-shelf-${shelf.status}`;

  return (
    <section className={styles.section} aria-labelledby={headingId}>
      <h2 id={headingId} className={styles.heading} aria-label={libraryShelfName(shelf.status, shelf.books.length)}>
        <span>{shelf.label}</span>
        <span className={styles.count}>{shelf.countText}</span>
      </h2>
      <div ref={frameRef} className={styles.frame}>
        {rows.length === 0 ? (
          <div className={`${styles.row} ${styles.emptyRow}`}>
            <p className={styles.empty}>{emptyShelfText(shelf.status)}</p>
          </div>
        ) : (
          rows.map((row) => (
            <ul key={row[0].book.userBookId} className={styles.row}>
              {row.map(({ book, face }) => (
                <li key={book.userBookId} className={styles.slot}>
                  <LibrarySpine
                    face={face}
                    label={spineLabel(book)}
                    selected={selectedId === book.userBookId}
                    onOpen={() => onOpen(book)}
                  />
                </li>
              ))}
            </ul>
          ))
        )}
      </div>
    </section>
  );
}
