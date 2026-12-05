import { useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import type { BookSearchItem } from "../../api/books";
import { bookPickErrorMessage, errorMessage, isAlreadyInShelf } from "../../api/errorMessage";
import { getMyBooks, type AddBookResponse, type MyBookItem } from "../../api/myBooks";
import { useAddBook, useResumeBook } from "../../api/useAddBook";
import { useBookSearch } from "../../api/useBookSearch";
import { useDebouncedValue } from "../../hooks/useDebouncedValue";
import {
  alreadyInShelfAction,
  alreadyInShelfMessage,
  finderButtonLabel,
  resolveButtonLabel,
} from "../../shelf/logForm";
import { BookCard } from "../BookCard";
import styles from "./BookFinder.module.css";

/** 검색 결과 한 줄의 진행 상태. 없으면 아직 누르지 않은 결과 */
type RowState =
  | { kind: "pending" }
  | { kind: "error"; message: string }
  /** 이미 서재에 있는데 다 읽음·읽고 싶음: 안내 + 다시 읽기·읽는 중으로 바꾸기 버튼 */
  | { kind: "offer"; action: "reread" | "start-reading"; item: MyBookItem; pending: boolean; error?: string };

/**
 * 검색 결과 + 담기 응답으로 위 목록에 넣을 카드를 만든다. 도서 정보는 검색 결과(예스24)를 화면 메모리에만 들고 있고 저장하지 않는다.
 * 서버 목록을 다시 받으면 같은 userBookId라 합칠 때 한 번만 보인다
 */
function toAddedItem(book: BookSearchItem, res: AddBookResponse): MyBookItem {
  return {
    userBookId: res.userBookId,
    status: res.status,
    addedAt: "",
    source: "YES24",
    itemId: book.itemId,
    detailUrl: book.detailUrl,
    currentCycle: null,
    bookInfo: {
      title: book.title,
      subTitle: book.subTitle,
      author: book.author,
      publisher: book.publisher,
      coverUrl: book.coverUrl,
      spineUrl: null,
      pages: book.pages,
      width: null,
      length: null,
      height: null,
    },
    bookInfoUnavailableReason: null,
  };
}

type BookFinderProps = {
  /** 위 목록(기록할 수 있는 책). 이미 있는 책은 서버에 보내지 않고 고르기만 한다 */
  books: readonly MyBookItem[];
  /** 책을 위 목록에 넣고(없으면) 고른다 */
  onPick: (item: MyBookItem) => void;
};

/**
 * 하루 기록 화면 아래 "다른 책 찾기" (#71). 결과를 누르면 서재에 읽는 중으로 담고 위 목록에서 고른다.
 * 이미 서재에 있는 책(409)은 내 목록에서 찾아: 읽는 중·멈춤이면 고르고, 다 읽음·읽고 싶음이면 안내 + 버튼으로 읽는 중으로 바꾼 뒤 고른다.
 * 출처("도서 정보 제공: 예스24")는 화면 맨 아래에 한 번 나오므로 여기서는 결과마다 예스24 링크만 둔다
 */
export function BookFinder({ books, onPick }: BookFinderProps) {
  const queryClient = useQueryClient();
  const [input, setInput] = useState("");
  const query = useDebouncedValue(input).trim();
  // 페이지는 "어느 검색어의 페이지인지"와 함께 저장한다 (검색어가 바뀌면 계산으로 1페이지)
  const [paging, setPaging] = useState({ query: "", page: 1 });
  const page = paging.query === query ? paging.page : 1;
  const search = useBookSearch(query, page);
  const sectionRef = useRef<HTMLElement>(null);

  const addMutation = useAddBook();
  const resumeMutation = useResumeBook();
  const [rows, setRows] = useState<Record<number, RowState>>({});
  // 같은 결과를 빠르게 두 번 눌러도 요청이 한 번만 나가게 한다 (state는 다음 렌더에야 바뀌어 첫 클릭 직후를 막지 못한다)
  const pendingRef = useRef<Set<number>>(new Set());

  const setRow = (itemId: number, state: RowState | undefined) => {
    setRows((prev) => {
      const next = { ...prev };
      if (state) next[itemId] = state;
      else delete next[itemId];
      return next;
    });
  };

  const goTo = (next: number) => {
    setPaging({ query, page: next });
    sectionRef.current?.scrollIntoView({ block: "start" });
  };

  /** 서버 목록을 새로 받아 itemId로 찾는다. 409 응답에는 userBookId·상태가 없어서다 */
  const findInShelf = async (itemId: number) => {
    const all = await queryClient.fetchQuery({
      queryKey: ["me", "books", "ALL"],
      queryFn: ({ signal }) => getMyBooks(undefined, signal),
      staleTime: 0,
      retry: false,
    });
    return { action: alreadyInShelfAction(itemId, all.items), items: all.items };
  };

  /**
   * 결과 한 권 고르기. mutateAsync를 쓰는 이유: mutate의 호출별 콜백은 연달아 부르면 마지막 호출에서만 실행되어 책별 결과를 받을 수 없다
   */
  const pick = async (book: BookSearchItem) => {
    const itemId = book.itemId;
    if (pendingRef.current.has(itemId)) return;

    const local = alreadyInShelfAction(itemId, books);
    if (local.kind === "pick") {
      const item = books.find((b) => b.userBookId === local.userBookId);
      if (item) onPick(item);
      setRow(itemId, undefined);
      return;
    }

    pendingRef.current.add(itemId);
    setRow(itemId, { kind: "pending" });
    try {
      const res = await addMutation.mutateAsync({ itemId, status: "READING" });
      onPick(toAddedItem(book, res));
      setRow(itemId, undefined);
    } catch (error) {
      if (!isAlreadyInShelf(error)) {
        setRow(itemId, { kind: "error", message: bookPickErrorMessage(error) });
        return;
      }
      try {
        const { action, items } = await findInShelf(itemId);
        const item = action.kind === "unknown" ? undefined : items.find((b) => b.userBookId === action.userBookId);
        if (action.kind === "unknown" || !item) {
          setRow(itemId, { kind: "error", message: alreadyInShelfMessage("unknown") });
        } else if (action.kind === "pick") {
          // 위 목록이 오래된 경우(다른 화면에서 상태를 바꿈). 바로 넣어 고르고 목록은 새로 받는다
          onPick(item);
          setRow(itemId, undefined);
          void queryClient.invalidateQueries({ queryKey: ["me", "books"] });
        } else {
          setRow(itemId, { kind: "offer", action: action.kind, item, pending: false });
        }
      } catch {
        setRow(itemId, { kind: "error", message: alreadyInShelfMessage("unknown") });
      }
    } finally {
      pendingRef.current.delete(itemId);
    }
  };

  /** 다 읽음 → 다시 읽기, 읽고 싶음 → 읽는 중으로 바꾼 뒤 위 목록에 넣고 고른다 */
  const resume = async (itemId: number, offer: Extract<RowState, { kind: "offer" }>) => {
    if (pendingRef.current.has(itemId)) return;
    pendingRef.current.add(itemId);
    setRow(itemId, { ...offer, pending: true, error: undefined });
    try {
      const res = await resumeMutation.mutateAsync({ userBookId: offer.item.userBookId, action: offer.action });
      onPick({ ...offer.item, status: res.status, currentCycle: res.currentCycle });
      setRow(itemId, undefined);
    } catch (error) {
      setRow(itemId, { ...offer, pending: false, error: bookPickErrorMessage(error) });
    } finally {
      pendingRef.current.delete(itemId);
    }
  };

  const renderResult = (book: BookSearchItem) => {
    const row = rows[book.itemId];
    const inList = books.some((b) => b.itemId === book.itemId);
    return (
      <li key={book.itemId}>
        <BookCard
          title={book.title}
          author={book.author}
          coverUrl={book.coverUrl}
          detailUrl={book.detailUrl}
          colorSeed={book.itemId}
        >
          {row?.kind === "offer" ? (
            <>
              <p className={styles.notice}>{alreadyInShelfMessage(row.action)}</p>
              <button
                type="button"
                className={styles.action}
                disabled={row.pending}
                onClick={() => void resume(book.itemId, row)}
              >
                {resolveButtonLabel(row.action, row.pending)}
              </button>
              {row.error && (
                <p className={styles.error} role="alert">
                  {row.error}
                </p>
              )}
            </>
          ) : (
            <>
              <button
                type="button"
                className={styles.action}
                disabled={row?.kind === "pending"}
                onClick={() => void pick(book)}
              >
                {finderButtonLabel({ inList, pending: row?.kind === "pending" })}
              </button>
              {row?.kind === "error" && (
                <p className={styles.error} role="alert">
                  {row.message}
                </p>
              )}
            </>
          )}
        </BookCard>
      </li>
    );
  };

  return (
    <section className={styles.finder} aria-labelledby="book-finder-heading" ref={sectionRef}>
      <h2 className={styles.heading} id="book-finder-heading">
        다른 책 찾기
      </h2>
      <label className={styles.label} htmlFor="book-finder-search">
        책 제목이나 저자
      </label>
      <input
        id="book-finder-search"
        className={styles.input}
        type="search"
        value={input}
        onChange={(e) => setInput(e.target.value)}
        placeholder="예: 소설, 작가 이름"
        autoComplete="off"
      />

      {query.length === 0 ? (
        <p className={styles.message}>찾은 책을 고르면 서재에 읽는 중으로 담고 위 목록에서 골라 둡니다.</p>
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
        <div aria-busy={search.isFetching} data-stale={search.isPlaceholderData || undefined} className={styles.results}>
          <p className={styles.count}>약 {search.data.totalCount.toLocaleString()}건</p>
          <ul className={styles.list}>{search.data.items.map(renderResult)}</ul>
          <nav className={styles.pager} aria-label="검색 결과 페이지">
            <button
              type="button"
              className={styles.button}
              disabled={page <= 1 || search.isFetching}
              onClick={() => goTo(page - 1)}
            >
              이전
            </button>
            <span className={styles.pageNo}>{search.data.page}쪽</span>
            <button
              type="button"
              className={styles.button}
              disabled={!search.data.hasNext || search.isFetching}
              onClick={() => goTo(page + 1)}
            >
              다음
            </button>
          </nav>
        </div>
      )}
    </section>
  );
}
