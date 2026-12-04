import { useState } from "react";
import type { BookSearchAttribution, BookSearchItem } from "../api/books";
import { errorMessage, isUnauthorized, LOGIN_URL, quickDoneErrorMessage } from "../api/errorMessage";
import { useBookSearch } from "../api/useBookSearch";
import { useQuickDone } from "../api/useQuickDone";
import { Attribution } from "../components/Attribution";
import { BookCard } from "../components/BookCard";
import { useDebouncedValue } from "../hooks/useDebouncedValue";
import { todayKst } from "../shelf/date";
import { monthLabel, selectableMonths, somewhereLabel } from "../shelf/quickDone";
import styles from "./YearAddPage.module.css";

/** 고른 책. 출처 표기는 그 책을 받은 검색 응답의 것을 함께 들고 다닌다 */
type Selected = { book: BookSearchItem; attribution: BookSearchAttribution };

/** 고른 완독 시점: 달(yyyy-MM) 또는 "기억 안 나요"(올해 어딘가, yyyy) */
type FinishedPick = { kind: "month"; month: string } | { kind: "year"; year: string };

/** "3월" 또는 "2026 어딘가" */
function pickLabel(pick: FinishedPick): string {
  return pick.kind === "month" ? monthLabel(pick.month) : somewhereLabel(pick.year);
}

/** 이번 방문에서 꽂은 책 (화면 표시용, 저장하지 않는다) */
type AddedBook = {
  userBookId: number;
  itemId: number;
  title: string | null;
  detailUrl: string;
  /** 완독 시점 표시 ("3월", "2026 어딘가") */
  finishedLabel: string;
  fromWish: boolean;
  attribution: BookSearchAttribution;
};

/**
 * 올해 읽은 책 꽂기 (/year/add, 기획서 4.8). 검색 → 책 선택 → 완독한 달 선택 → 꽂기 → 검색창으로 돌아가 다음 책.
 * 달이 기억나지 않으면 "기억 안 나요"로 올해 어딘가(finishedYear)에 꽂는다 (#47).
 * 방금 꽂은 책은 이 화면 상태에만 둔다 (다른 화면에 다녀오면 비워진다).
 */
export function YearAddPage() {
  const [input, setInput] = useState("");
  const query = useDebouncedValue(input).trim();
  const [selected, setSelected] = useState<Selected | null>(null);
  const [pick, setPick] = useState<FinishedPick | null>(null);
  const [added, setAdded] = useState<AddedBook[]>([]);
  const [notice, setNotice] = useState("");
  // 책을 꽂거나 선택을 취소하면 다시 나타나는 검색창에 포커스를 준다 (검색창은 그때 새로 마운트된다)
  const [focusSearch, setFocusSearch] = useState(false);

  const search = useBookSearch(query);
  const mutation = useQuickDone();
  const today = todayKst();
  const months = selectableMonths(today);
  const thisYear = today.slice(0, 4);

  const select = (book: BookSearchItem, attribution: BookSearchAttribution) => {
    setSelected({ book, attribution });
    setPick(null);
    setNotice("");
    mutation.reset();
  };

  const cancel = () => {
    setSelected(null);
    setPick(null);
    mutation.reset();
    setFocusSearch(true);
  };

  const submit = () => {
    if (!selected || !pick || mutation.isPending) return;
    const { book, attribution } = selected;
    const label = pickLabel(pick);
    mutation.mutate(
      pick.kind === "month"
        ? { itemId: book.itemId, finishedMonth: pick.month }
        : { itemId: book.itemId, finishedYear: Number(pick.year) },
      {
        onSuccess: (res) => {
          setAdded((prev) => [
            {
              userBookId: res.userBookId,
              itemId: book.itemId,
              title: book.title,
              detailUrl: book.detailUrl,
              finishedLabel: label,
              fromWish: res.fromWish,
              attribution,
            },
            ...prev,
          ]);
          setNotice(`${label}에 꽂았습니다. 다음 책을 검색해 주세요.`);
          setSelected(null);
          setPick(null);
          setInput("");
          setFocusSearch(true);
        },
      },
    );
  };

  const attribution = search.data?.attribution ?? selected?.attribution ?? added[0]?.attribution;

  return (
    <main className={styles.page}>
      <h1 className={styles.heading}>올해 읽은 책 꽂기</h1>
      <p className={styles.lead}>올해 다 읽은 책을 찾아 완독한 달에 꽂아 주세요.</p>

      <p className={styles.notice} aria-live="polite">
        {notice}
      </p>

      {selected ? (
        <section className={styles.step} aria-label="완독한 달 고르기">
          <BookCard
            title={selected.book.title}
            author={selected.book.author}
            coverUrl={selected.book.coverUrl}
            detailUrl={selected.book.detailUrl}
            colorSeed={selected.book.itemId}
          />
          <h2 className={styles.subheading} id="month-heading">
            언제 다 읽었나요?
          </h2>
          <div className={styles.months} role="group" aria-labelledby="month-heading">
            {months.map((m) => (
              <button
                key={m}
                type="button"
                className={styles.month}
                aria-pressed={pick?.kind === "month" && pick.month === m}
                onClick={() => setPick({ kind: "month", month: m })}
              >
                {monthLabel(m)}
              </button>
            ))}
            <button
              type="button"
              className={`${styles.month} ${styles.somewhere}`}
              aria-pressed={pick?.kind === "year"}
              onClick={() => setPick({ kind: "year", year: thisYear })}
            >
              기억 안 나요 ({somewhereLabel(thisYear)})
            </button>
          </div>

          {mutation.error && (
            <div className={styles.error} role="alert">
              <p>{quickDoneErrorMessage(mutation.error)}</p>
              {isUnauthorized(mutation.error) && (
                <a className={styles.button} href={LOGIN_URL}>
                  로그인하기
                </a>
              )}
            </div>
          )}

          <div className={styles.actions}>
            <button type="button" className={styles.button} onClick={cancel}>
              다른 책 고르기
            </button>
            <button
              type="button"
              className={styles.primary}
              disabled={!pick || mutation.isPending}
              onClick={submit}
            >
              {mutation.isPending ? "꽂는 중…" : "꽂기"}
            </button>
          </div>
        </section>
      ) : (
        <section className={styles.step} aria-label="책 검색">
          <label className={styles.label} htmlFor="year-add-search">
            책 제목이나 저자
          </label>
          <input
            id="year-add-search"
            autoFocus={focusSearch}
            className={styles.input}
            type="search"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="예: 소설, 작가 이름"
            autoComplete="off"
          />

          {query.length === 0 ? null : search.error ? (
            <div className={styles.message} role="alert">
              <p>{errorMessage(search.error)}</p>
              {isUnauthorized(search.error) && (
                <a className={styles.button} href={LOGIN_URL}>
                  로그인하기
                </a>
              )}
            </div>
          ) : search.isPending ? (
            <p className={styles.message} aria-live="polite">
              검색 중…
            </p>
          ) : search.data.items.length === 0 ? (
            <p className={styles.message}>검색 결과가 없습니다.</p>
          ) : (
            <ul
              className={styles.list}
              aria-busy={search.isFetching}
              data-stale={search.isPlaceholderData || undefined}
            >
              {search.data.items.map((book) => (
                <li key={book.itemId}>
                  <BookCard
                    title={book.title}
                    author={book.author}
                    coverUrl={book.coverUrl}
                    detailUrl={book.detailUrl}
                    colorSeed={book.itemId}
                  >
                    <button
                      type="button"
                      className={styles.pick}
                      onClick={() => select(book, search.data.attribution)}
                    >
                      이 책 고르기
                    </button>
                  </BookCard>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {added.length > 0 && (
        <section className={styles.added} aria-labelledby="added-heading">
          <h2 className={styles.subheading} id="added-heading">
            방금 꽂은 책 {added.length}권
          </h2>
          <ul className={styles.list}>
            {added.map((item) => (
              <li key={item.userBookId}>
                <BookCard
                  title={item.title}
                  author={null}
                  coverUrl={null}
                  detailUrl={item.detailUrl}
                  colorSeed={item.itemId}
                >
                  <p className={styles.meta}>
                    {item.finishedLabel} 완독{item.fromWish ? " · 위시리스트에서 옮김" : ""}
                  </p>
                </BookCard>
              </li>
            ))}
          </ul>
        </section>
      )}

      {attribution && <Attribution attribution={attribution} />}
    </main>
  );
}
