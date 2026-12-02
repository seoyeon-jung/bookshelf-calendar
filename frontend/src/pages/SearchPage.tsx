import { useState } from "react";
import { useBookSearch } from "../api/useBookSearch";
import { errorMessage, isUnauthorized, LOGIN_URL } from "../api/errorMessage";
import { useDebouncedValue } from "../hooks/useDebouncedValue";
import { Attribution } from "../components/Attribution";
import { BookCard } from "../components/BookCard";
import styles from "./SearchPage.module.css";

/** 도서 검색 (/search). 결과마다 예스24 링크, 목록 하단에 출처 한 번 */
export function SearchPage() {
  const [input, setInput] = useState("");
  const query = useDebouncedValue(input).trim();
  // 페이지는 "어느 검색어의 페이지인지"와 함께 저장한다.
  // 검색어가 바뀌면 effect로 되돌리지 않고 계산으로 1페이지가 되어, 이전 검색어로 불필요한 요청이 나가지 않는다
  const [paging, setPaging] = useState({ query: "", page: 1 });
  const page = paging.query === query ? paging.page : 1;

  const { data, error, isPending, isFetching, isPlaceholderData } = useBookSearch(query, page);

  const goTo = (next: number) => {
    setPaging({ query, page: next });
    window.scrollTo({ top: 0 });
  };

  return (
    <main className={styles.page}>
      <h1 className={styles.heading}>책 검색</h1>
      <label className={styles.label} htmlFor="book-search">
        책 제목이나 저자
      </label>
      <input
        id="book-search"
        className={styles.input}
        type="search"
        value={input}
        onChange={(e) => setInput(e.target.value)}
        placeholder="예: 소설, 작가 이름"
        autoComplete="off"
      />

      {query.length === 0 ? (
        <p className={styles.message}>검색어를 입력하면 결과가 표시됩니다.</p>
      ) : error ? (
        <div className={styles.message} role="alert">
          <p>{errorMessage(error)}</p>
          {isUnauthorized(error) && (
            <a className={styles.button} href={LOGIN_URL}>
              로그인하기
            </a>
          )}
        </div>
      ) : isPending ? (
        <p className={styles.message} aria-live="polite">
          검색 중…
        </p>
      ) : data.items.length === 0 ? (
        <p className={styles.message}>검색 결과가 없습니다.</p>
      ) : (
        <section
          className={styles.results}
          aria-busy={isFetching}
          data-stale={isPlaceholderData || undefined}
        >
          <p className={styles.count}>약 {data.totalCount.toLocaleString()}건</p>
          <ul className={styles.list}>
            {data.items.map((book) => (
              <li key={book.itemId}>
                <BookCard
                  title={book.title}
                  author={book.author}
                  coverUrl={book.coverUrl}
                  detailUrl={book.detailUrl}
                  colorSeed={book.itemId}
                />
              </li>
            ))}
          </ul>
          <nav className={styles.pager} aria-label="검색 결과 페이지">
            <button
              type="button"
              className={styles.button}
              disabled={page <= 1 || isFetching}
              onClick={() => goTo(page - 1)}
            >
              이전
            </button>
            <span className={styles.pageNo}>{data.page}쪽</span>
            <button
              type="button"
              className={styles.button}
              disabled={!data.hasNext || isFetching}
              onClick={() => goTo(page + 1)}
            >
              다음
            </button>
          </nav>
          <Attribution attribution={data.attribution} />
        </section>
      )}
    </main>
  );
}
