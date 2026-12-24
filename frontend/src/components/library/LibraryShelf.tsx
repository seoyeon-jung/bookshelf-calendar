import type { MyBookItem } from "../../api/myBooks";
import { useElementWidth } from "../../hooks/useElementWidth";
import { useSpineImages } from "../../hooks/useSpineImages";
import {
  DEFAULT_ROW_WIDTH,
  EMPTY_TEXT_WIDTH,
  LIBRARY_SPINE_GAP,
  emptyShelfText,
  libraryDecor,
  libraryShelfName,
  resolveFace,
  rowUsedWidth,
  spineFace,
  spineLabel,
  splitRows,
  type LibraryDecor,
  type LibraryShelf as Shelf,
} from "../../shelf/library";
import { ShelfDecor } from "../ShelfDecor";
import { LibrarySpine } from "./LibrarySpine";
import styles from "./LibraryShelf.module.css";

/** 선반 줄의 좌우 안쪽 여백(px). CSS .row padding-inline과 같다 */
const ROW_PADDING = 4;

type LibraryShelfProps = {
  shelf: Shelf<MyBookItem>;
  selectedId: number | null;
  onOpen: (book: MyBookItem) => void;
  /** 탭 패널로 쓸 때 (#77 탭): 제목 대신 탭이 이름이 된다 (role="tabpanel", aria-labelledby = 고른 탭) */
  panel?: { id: string; labelledBy: string };
};

/** 남는 자리의 소품. 장식이라 스크린리더는 읽지 않는다 */
function decorOf(items: LibraryDecor[]) {
  return items.map((d) => <ShelfDecor key={d.kind} kind={d.kind} height={d.height} />);
}

/**
 * 서재의 상태 선반 하나 (#77): 이름·권수 + 선반 줄들. 마지막 줄에 자리가 남으면 소품을 둔다 (#108).
 * 책등은 폭이 서로 달라서, 틀의 실제 너비(ResizeObserver, 못 재면 390px 기준값)에 맞춰 넘치면 다음 줄로 넘긴다.
 * 이미지 책등은 판형 폭으로 자리를 잡았다가, 이미지를 불러오면 실제 비율 폭(또는 대체 색 책등)으로 바꾸고 줄을 다시 나눈다.
 */
export function LibraryShelf({ shelf, selectedId, onOpen, panel }: LibraryShelfProps) {
  const [frameRef, measured] = useElementWidth<HTMLDivElement>();
  const rowWidth = measured ? measured - ROW_PADDING * 2 : DEFAULT_ROW_WIDTH;
  // 책등 이미지 URL별 불러오기 결과 (화면 메모리에만, 저장 없음. 세 화면 공용 훅)
  const images = useSpineImages();
  const faces = shelf.books.map((book) => {
    const base = spineFace(book);
    const state = images.stateOf(base.url);
    return { book, face: resolveFace(base, state), loading: base.kind === "image" && state === undefined };
  });
  const rows = splitRows(faces, (f) => f.face.width, rowWidth, LIBRARY_SPINE_GAP);
  const lastRow = rows.at(-1);
  const decor = libraryDecor(
    shelf.status,
    lastRow ? rowUsedWidth(lastRow.map((f) => f.face.width)) : EMPTY_TEXT_WIDTH,
    rowWidth,
  );
  const headingId = `library-shelf-${shelf.status}`;

  const frame = (
    <div ref={frameRef} className={styles.frame}>
      {rows.length === 0 ? (
        <div className={`${styles.row} ${styles.emptyRow}`}>
          <p className={styles.empty}>{emptyShelfText(shelf.status)}</p>
          {decor.length > 0 && <div className={styles.decor}>{decorOf(decor)}</div>}
        </div>
      ) : (
        rows.map((row) => (
          <ul key={row[0].book.userBookId} className={styles.row}>
            {row.map(({ book, face, loading }) => (
              <li key={book.userBookId} className={styles.slot}>
                <LibrarySpine
                  face={face}
                  loading={loading}
                  label={spineLabel(book)}
                  selected={selectedId === book.userBookId}
                  onOpen={() => onOpen(book)}
                  onImageLoad={(naturalWidth, naturalHeight) => {
                    if (face.url) images.onLoad(face.url, naturalWidth, naturalHeight);
                  }}
                  onImageError={() => {
                    if (face.url) images.onError(face.url);
                  }}
                />
              </li>
            ))}
            {row === lastRow && decor.length > 0 && (
              <li className={styles.decor} aria-hidden="true">
                {decorOf(decor)}
              </li>
            )}
          </ul>
        ))
      )}
    </div>
  );

  if (panel) {
    return (
      <div role="tabpanel" id={panel.id} aria-labelledby={panel.labelledBy} tabIndex={0} className={styles.panel}>
        {frame}
      </div>
    );
  }

  return (
    <section className={styles.section} aria-labelledby={headingId}>
      <h2 id={headingId} className={styles.heading} aria-label={libraryShelfName(shelf.status, shelf.books.length)}>
        <span>{shelf.label}</span>
        <span className={styles.count}>{shelf.countText}</span>
      </h2>
      {frame}
    </section>
  );
}
