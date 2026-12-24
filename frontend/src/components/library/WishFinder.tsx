import { useRef, useState } from "react";
import type { BookSearchItem } from "../../api/books";
import { bookPickErrorMessage, errorMessage } from "../../api/errorMessage";
import type { MyBookItem } from "../../api/myBooks";
import { useAddBook } from "../../api/useAddBook";
import { useBookSearch } from "../../api/useBookSearch";
import { useDebouncedValue } from "../../hooks/useDebouncedValue";
import { wishAddState, wishAddText } from "../../shelf/library";
import { Attribution } from "../Attribution";
import { QuickAddResult } from "../quickAdd/QuickAddResult";
import styles from "./WishFinder.module.css";

/**
 * 읽고 싶은 책 찾기 (#135). 서재의 바텀 시트 안에서 예스24를 검색해 "읽고 싶은 책"으로 담는다.
 * 담아도 시트를 닫지 않아 여러 권을 이어 담는다. 이미 서재에 있는 책은 버튼 대신 상태를 보여 준다.
 * 도서 정보는 검색 결과를 화면에만 보여 주고 저장하지 않는다
 */
export function WishFinder({ books }: { books: readonly MyBookItem[] }) {
  const [input, setInput] = useState("");
  const query = useDebouncedValue(input).trim();
  const search = useBookSearch(query);
  const mutation = useAddBook();
  const [addedIds, setAddedIds] = useState<ReadonlySet<number>>(new Set());
  // 담는 중인 책(itemId). state는 버튼 표시용, ref는 연달아 눌렀을 때 렌더 전에도 바로 막는 용도
  const [pendingIds, setPendingIds] = useState<ReadonlySet<number>>(new Set());
  const pendingRef = useRef(new Set<number>());
  const [errors, setErrors] = useState<Record<number, string>>({});

  /** mutateAsync를 쓰는 이유: mutate의 호출별 콜백은 연달아 부르면 마지막 호출에서만 실행되어 책별 결과를 받을 수 없다 */
  const add = async (book: BookSearchItem) => {
    const id = book.itemId;
    if (pendingRef.current.has(id)) return;
    pendingRef.current.add(id);
    setPendingIds(new Set(pendingRef.current));
    setErrors((prev) => Object.fromEntries(Object.entries(prev).filter(([key]) => Number(key) !== id)));
    try {
      await mutation.mutateAsync({ itemId: id, status: "WISH" });
      setAddedIds((prev) => new Set(prev).add(id));
    } catch (error) {
      setErrors((prev) => ({ ...prev, [id]: bookPickErrorMessage(error) }));
    } finally {
      pendingRef.current.delete(id);
      setPendingIds(new Set(pendingRef.current));
    }
  };

  const renderResult = (book: BookSearchItem) => {
    const state = wishAddState(book.itemId, books, pendingIds, addedIds);
    const text = wishAddText(state);
    const error = errors[book.itemId];
    return (
      <li key={book.itemId}>
        <QuickAddResult
          title={book.title}
          author={book.author}
          coverUrl={book.coverUrl}
          detailUrl={book.detailUrl}
          itemId={book.itemId}
          action={
            state.kind === "ready" || state.kind === "pending" ? (
              <button
                type="button"
                className={styles.add}
                disabled={state.kind === "pending"}
                aria-label={`${book.title ?? "이 책"} ${text}`}
                onClick={() => void add(book)}
              >
                {text}
              </button>
            ) : (
              <span className={state.kind === "added" ? styles.added : styles.inShelf} role="status">
                {text}
              </span>
            )
          }
        >
          {error && (
            <p className={styles.error} role="alert">
              {error}
            </p>
          )}
        </QuickAddResult>
      </li>
    );
  };

  return (
    <div className={styles.finder}>
      <input
        // 시트(dialog)가 열릴 때 닫기 버튼 대신 검색창에 포커스가 간다. React의 autoFocus는 dialog가 읽는 속성을 남기지 않는다
        ref={(el) => el?.setAttribute("autofocus", "")}
        className={styles.input}
        type="search"
        aria-label="책 제목이나 저자 검색"
        placeholder="책 제목이나 저자"
        value={input}
        onChange={(e) => setInput(e.target.value)}
        enterKeyHint="search"
        autoComplete="off"
      />

      {query.length === 0 ? (
        <p className={styles.message}>나중에 읽을 책을 찾아 담아 두세요.</p>
      ) : search.error ? (
        <p className={styles.message} role="alert">
          {errorMessage(search.error)}
        </p>
      ) : search.isPending ? (
        <p className={styles.message} aria-live="polite">
          검색 중…
        </p>
      ) : search.data.items.length === 0 ? (
        <p className={styles.message}>검색 결과가 없습니다.</p>
      ) : (
        <>
          <ul className={styles.list} aria-busy={search.isFetching} data-stale={search.isPlaceholderData || undefined}>
            {search.data.items.map(renderResult)}
          </ul>
          <Attribution attribution={search.data.attribution} />
        </>
      )}
    </div>
  );
}
