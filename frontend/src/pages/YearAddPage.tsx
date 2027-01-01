import { useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import type { BookSearchAttribution, BookSearchItem } from "../api/books";
import { errorMessage, isUnauthorized, quickDoneErrorMessage } from "../api/errorMessage";
import type { QuickDoneRequest } from "../api/myBooks";
import { useBookSearch } from "../api/useBookSearch";
import { useQuickDone } from "../api/useQuickDone";
import { Attribution } from "../components/Attribution";
import { AddedSheet, type AddedShelfBook } from "../components/quickAdd/AddedSheet";
import { LoginLink } from "../components/LoginLink";
import { QuickAddResult } from "../components/quickAdd/QuickAddResult";
import { useDebouncedValue } from "../hooks/useDebouncedValue";
import { todayKst } from "../shelf/date";
import { isPastYear, parseYearParam, yearPath } from "../shelf/year";
import {
  addedNotice,
  addedSummary,
  monthLabel,
  quickAddState,
  quickAddStateText,
  searchCountLine,
  selectableMonths,
  somedayLabel,
} from "../shelf/quickDone";
import styles from "./YearAddPage.module.css";

/** 고른 책. 출처 표기는 그 책을 받은 검색 응답의 것을 함께 들고 다닌다 */
type Selected = { book: BookSearchItem; attribution: BookSearchAttribution };

/** 고른 완독 시점: 달(yyyy-MM) 또는 "기억 안 나요"(그 해 언젠가, yyyy) */
type FinishedPick = { kind: "month"; month: string } | { kind: "year"; year: string };

/** "3월" 또는 "2026 언젠가" */
function pickLabel(pick: FinishedPick): string {
  return pick.kind === "month" ? monthLabel(pick.month) : somedayLabel(pick.year);
}

function quickDoneRequest(itemId: number, pick: FinishedPick): QuickDoneRequest {
  return pick.kind === "month"
    ? { itemId, finishedMonth: pick.month }
    : { itemId, finishedYear: Number(pick.year) };
}

/** 이번 방문에서 꽂은 책 (화면 표시용, 저장하지 않는다). 아래 시트에 쓰는 필드 + 중복 방지·출처용 필드 */
type AddedBook = AddedShelfBook & {
  itemId: number;
  attribution: BookSearchAttribution;
};

/** 책 한 권의 꽂기 실패 문구 (합니다체) + 로그인이 필요하면 로그인 링크 */
function QuickDoneError({ error }: { error: unknown }) {
  return (
    <div className={styles.error} role="alert">
      <p>{quickDoneErrorMessage(error)}</p>
      {isUnauthorized(error) && (
        <LoginLink className={styles.button}>
          로그인하기
        </LoginLink>
      )}
    </div>
  );
}

/**
 * 읽은 책 꽂기 (/year/add?year=, 기획서 4.8). 연간 책장에서 보던 해에 꽂고 그 해 책장으로 돌아간다 (#119).
 * 완독한 달을 먼저 고르면 검색 결과에서 탭 한 번으로 꽂는다 (#56). 달이 없으면 책 선택 → 달 선택 → 꽂기.
 * 달이 기억나지 않으면 "기억 안 나요"로 그 해 언젠가(finishedYear)에 꽂는다 (#47).
 * 고른 달과 방금 꽂은 책은 이 화면 상태에만 둔다 (다른 화면에 다녀오면 비워진다).
 */
export function YearAddPage() {
  const [input, setInput] = useState("");
  const query = useDebouncedValue(input).trim();
  const [selected, setSelected] = useState<Selected | null>(null);
  // 고른 달은 꽂은 뒤에도 다음 책에 그대로 쓴다 (#56)
  const [pick, setPick] = useState<FinishedPick | null>(null);
  // 달을 고른 뒤에는 한 줄로 접는다. "달 바꾸기"로 다시 편다
  const [pickerOpen, setPickerOpen] = useState(false);
  const [added, setAdded] = useState<AddedBook[]>([]);
  const [notice, setNotice] = useState("");
  // 선택을 끝내거나 취소하면 다시 나타나는 검색창에 포커스를 준다 (검색창은 그때 새로 마운트된다)
  const [focusSearch, setFocusSearch] = useState(false);
  // 꽂는 중인 책(itemId). state는 버튼 표시용, ref는 같은 책을 연달아 눌렀을 때 렌더 전에도 바로 막는 용도
  const [pendingIds, setPendingIds] = useState<ReadonlySet<number>>(new Set());
  const pendingRef = useRef(new Set<number>());
  // 책별 마지막 꽂기 실패. 여러 권을 동시에 꽂을 수 있어 하나의 mutation.error로는 어느 책인지 알 수 없다
  const [errors, setErrors] = useState<ReadonlyMap<number, unknown>>(new Map());

  const search = useBookSearch(query);
  const mutation = useQuickDone();
  const today = todayKst();
  const [params] = useSearchParams();
  const year = parseYearParam(params.get("year"), today);
  const past = isPastYear(year, today);
  const shelfPath = yearPath(year, today);
  const months = selectableMonths(today, year);
  const addedIds = new Set(added.map((item) => item.itemId));
  const summary = addedSummary(added.length);

  const setPending = (itemId: number, pending: boolean) => {
    if (pending) pendingRef.current.add(itemId);
    else pendingRef.current.delete(itemId);
    setPendingIds(new Set(pendingRef.current));
  };

  const setError = (itemId: number, error: unknown) => {
    setErrors((prev) => {
      const next = new Map(prev);
      if (error === undefined) next.delete(itemId);
      else next.set(itemId, error);
      return next;
    });
  };

  /**
   * 한 권 꽂기. 여러 권을 병렬로 꽂을 수 있다 (서버가 같은 사용자의 요청을 users 행 락으로 한 줄로 세운다).
   * mutateAsync를 쓰는 이유: mutate의 호출별 콜백은 연달아 부르면 마지막 호출에서만 실행되어 책별 결과를 받을 수 없다.
   * 캐시 무효화(["me","books"], ["me","year-shelf"])는 useQuickDone의 onSuccess가 호출마다 한다.
   * @returns 꽂았으면 true
   */
  const addBook = async (
    book: BookSearchItem,
    attribution: BookSearchAttribution,
    finished: FinishedPick,
  ): Promise<boolean> => {
    if (pendingRef.current.has(book.itemId) || addedIds.has(book.itemId)) return false;
    const label = pickLabel(finished);
    setPending(book.itemId, true);
    setError(book.itemId, undefined);
    setNotice("");
    try {
      const res = await mutation.mutateAsync(quickDoneRequest(book.itemId, finished));
      setAdded((prev) => [
        {
          userBookId: res.userBookId,
          bookId: res.bookId,
          pages: book.pages,
          itemId: book.itemId,
          title: book.title,
          finishedLabel: label,
          attribution,
        },
        ...prev,
      ]);
      setNotice(addedNotice(label, res.fromWish));
      return true;
    } catch (error) {
      setError(book.itemId, error);
      return false;
    } finally {
      setPending(book.itemId, false);
    }
  };

  const select = (book: BookSearchItem, attribution: BookSearchAttribution) => {
    setSelected({ book, attribution });
    setNotice("");
  };

  const cancel = () => {
    setSelected(null);
    setFocusSearch(true);
  };

  // 달 선택 단계에서 꽂기. 성공하면 검색어를 그대로 둔 채 결과 목록으로 돌아간다 (고른 달로 다음 책을 바로 꽂게)
  const submit = async () => {
    if (!selected || !pick) return;
    if (await addBook(selected.book, selected.attribution, pick)) {
      setSelected(null);
      setFocusSearch(true);
    }
  };

  const choose = (next: FinishedPick) => {
    setPick(next);
    setPickerOpen(false);
  };

  const monthGrid = (
    <div className={styles.months} role="group" aria-labelledby="month-heading">
      {months.map((m) => (
        <button
          key={m}
          type="button"
          className={styles.month}
          aria-pressed={pick?.kind === "month" && pick.month === m}
          onClick={() => choose({ kind: "month", month: m })}
        >
          {monthLabel(m)}
        </button>
      ))}
      <button
        type="button"
        className={`${styles.month} ${styles.someday}`}
        aria-pressed={pick?.kind === "year"}
        onClick={() => choose({ kind: "year", year: String(year) })}
      >
        기억 안 나요 ({somedayLabel(String(year))})
      </button>
    </div>
  );

  const attribution = search.data?.attribution ?? selected?.attribution ?? added[0]?.attribution;
  const selectedPending = selected ? pendingIds.has(selected.book.itemId) : false;
  const selectedError = selected ? errors.get(selected.book.itemId) : undefined;

  return (
    <main className={styles.page}>
      {summary && (
        <div className={styles.summary}>
          <span>{summary}</span>
          <span aria-hidden="true">·</span>
          <Link className={styles.summaryLink} to={shelfPath}>
            내 책장 보기
          </Link>
        </div>
      )}

      <header className={styles.topbar}>
        <Link className={styles.back} to={shelfPath} aria-label={`${year} 책장으로 돌아가기`}>
          <svg
            width="20"
            height="20"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            aria-hidden="true"
          >
            <path d="M15 6l-6 6 6 6" />
          </svg>
        </Link>
        <h1 className={styles.heading}>{year}년에 읽은 책 꽂기</h1>
      </header>

      {!pick && <p className={styles.lead}>날짜를 몰라도 괜찮습니다. 달만 골라도 그달 책장과 연간 책장에 꽂힙니다.</p>}

      <p className={styles.notice} aria-live="polite">
        {notice}
      </p>

      {selected ? (
        <section className={styles.step} aria-label="완독한 달 고르기">
          <QuickAddResult
            title={selected.book.title}
            author={selected.book.author}
            coverUrl={selected.book.coverUrl}
            detailUrl={selected.book.detailUrl}
            itemId={selected.book.itemId}
            selected
          />
          <h2 className={styles.subheading} id="month-heading">
            언제 다 읽었나요?
          </h2>
          {monthGrid}

          {selectedError !== undefined && <QuickDoneError error={selectedError} />}

          <div className={styles.actions}>
            <button type="button" className={styles.button} onClick={cancel}>
              다른 책 고르기
            </button>
            <button
              type="button"
              className={styles.primary}
              disabled={!pick || selectedPending}
              onClick={submit}
            >
              {selectedPending ? "꽂는 중…" : "꽂기"}
            </button>
          </div>
        </section>
      ) : (
        <section className={styles.step} aria-label="책 검색">
          {pick && !pickerOpen ? (
            <div className={styles.picked}>
              <p className={styles.pickedText}>{past && pick.kind === "month" && `${year}년 `}
                {pickLabel(pick)}에 꽂습니다</p>
              <button type="button" className={styles.button} onClick={() => setPickerOpen(true)}>
                달 바꾸기
              </button>
            </div>
          ) : (
            <>
                <h2 className={styles.subheading} id="month-heading">
                  언제 다 읽었나요?
                </h2>
                {monthGrid}
            </>
          )}

          <label className={styles.search}>
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              aria-hidden="true"
            >
              <circle cx="11" cy="11" r="7" />
              <path d="M20 20l-3.5-3.5" />
            </svg>
            <input
              id="year-add-search"
              aria-label="책 제목이나 저자 검색"
              autoFocus={focusSearch}
              className={styles.input}
              type="search"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="책 제목이나 저자"
              autoComplete="off"
            />
          </label>

          {query.length === 0 ? null : search.error ? (
            <div className={styles.message} role="alert">
              <p>{errorMessage(search.error)}</p>
              {isUnauthorized(search.error) && (
                <LoginLink className={styles.button}>
                  로그인하기
                </LoginLink>
              )}
            </div>
          ) : search.isPending ? (
            <p className={styles.message} aria-live="polite">
              검색 중…
            </p>
          ) : search.data.items.length === 0 ? (
            <p className={styles.message}>검색 결과가 없습니다.</p>
          ) : (
            <>
            <p className={styles.count}>{searchCountLine(search.data.items.length)}</p>
            <ul
              className={styles.list}
              aria-busy={search.isFetching}
              data-stale={search.isPlaceholderData || undefined}
            >
              {search.data.items.map((book) => {
                const state = quickAddState(book.itemId, pick !== null, pendingIds, addedIds);
                const error = errors.get(book.itemId);
                return (
                  <li key={book.itemId}>
                    <QuickAddResult
                      title={book.title}
                      author={book.author}
                      coverUrl={book.coverUrl}
                      detailUrl={book.detailUrl}
                      itemId={book.itemId}
                      action={
                        state === "needs-pick" ? (
                          <button
                            type="button"
                            className={styles.state}
                            data-state={state}
                            aria-label="이 책 고르기"
                            onClick={() => select(book, search.data.attribution)}
                          >
                            {quickAddStateText(state)}
                          </button>
                        ) : state === "ready" && pick ? (
                          <button
                            type="button"
                            className={styles.state}
                            data-state={state}
                            // 스크린리더에서도 어느 달에 꽂는지 알 수 있게 (예: "3월에 꽂기")
                            aria-label={`${pickLabel(pick)}에 꽂기`}
                            onClick={() => void addBook(book, search.data.attribution, pick)}
                          >
                            {quickAddStateText(state)}
                          </button>
                        ) : (
                          <button type="button" className={styles.state} data-state={state} disabled>
                            {state === "added" && (
                              <svg
                                width="16"
                                height="16"
                                viewBox="0 0 24 24"
                                fill="none"
                                stroke="currentColor"
                                strokeWidth="2.6"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                aria-hidden="true"
                              >
                                <path d="M5 12l5 5 9-10" />
                              </svg>
                            )}
                            {quickAddStateText(state)}
                          </button>
                        )
                      }
                    >
                      {error !== undefined && <QuickDoneError error={error} />}
                    </QuickAddResult>
                  </li>
                );
              })}
            </ul>
            </>
          )}
        </section>
      )}

      {attribution && <Attribution attribution={attribution} />}

      {added.length > 0 && <AddedSheet books={added} year={year} shelfPath={shelfPath} />}
    </main>
  );
}
