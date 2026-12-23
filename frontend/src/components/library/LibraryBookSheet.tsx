import { Link } from "react-router-dom";
import type { MyBookItem } from "../../api/myBooks";
import { BookCard } from "../BookCard";
import { BookStatusActions } from "../BookStatusActions";
import { STATUS_LABEL, coverColorSeed, cycleText, libraryBookTitle } from "../../shelf/library";
import { isLoggableStatus, logLinkLabel } from "../../shelf/logForm";
import { RemoveBookAction } from "./RemoveBookAction";
import styles from "./LibraryBookSheet.module.css";

/**
 * 서재 책등을 눌렀을 때 바텀 시트 내용 (#77): 표지·제목·상태·N회독, 예스24 상품 링크(BookCard),
 * 읽는 중·잠시 멈춤이면 "오늘 기록하기"(/add?book=, #68과 같은 동작)
 */
export function LibraryBookSheet({ book, onRemoved }: { book: MyBookItem; onRemoved: () => void }) {
  const cycle = cycleText(book);
  const title = book.bookInfo?.title ?? null;

  return (
    <div className={styles.content}>
      <BookCard
        title={title}
        // 서재는 내 기록이 중심이라 저자 줄을 일부러 숨긴다 (#68)
        author={null}
        coverUrl={book.bookInfo?.coverUrl ?? null}
        detailUrl={book.detailUrl}
        colorSeed={coverColorSeed(book.color)}
        fallbackText={libraryBookTitle(book)}
      >
        <p className={styles.record}>
          <span className={styles.status}>{STATUS_LABEL[book.status]}</span>
          {cycle && <span>{cycle}</span>}
        </p>
      </BookCard>
      {isLoggableStatus(book.status) && (
        <Link className={styles.logButton} to={`/add?book=${book.userBookId}`} aria-label={logLinkLabel(title)}>
          오늘 기록하기
        </Link>
      )}
      {/* 상태 바꾸기 (#93). 바꾸면 목록을 다시 불러와 이 시트도 새 상태로 바뀐다 */}
      <BookStatusActions userBookId={book.userBookId} status={book.status} title={title} />
      <RemoveBookAction userBookId={book.userBookId} status={book.status} onRemoved={onRemoved} />
    </div>
  );
}
