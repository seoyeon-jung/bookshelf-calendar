import { useCallback, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { errorMessage, isUnauthorized, LOGIN_URL, logErrorMessage } from "../api/errorMessage";
import type { CreateLogRequest } from "../api/logs";
import type { MyBookItem } from "../api/myBooks";
import { useCreateLogs } from "../api/useCreateLogs";
import { useMyBooks } from "../api/useMyBooks";
import { Attribution } from "../components/Attribution";
import { BookCard } from "../components/BookCard";
import { BottomSheet } from "../components/BottomSheet";
import { BookFinder } from "../components/log/BookFinder";
import { addDays, formatMonthDay, todayKst } from "../shelf/date";
import {
  draftSummary,
  finishLabel,
  logDraftErrorMessage,
  MEMO_MAX,
  isSearching,
  mergeLoggableBooks,
  parseBookParam,
  parseReadDateParam,
  scrollBehaviorFor,
  splitResults,
  submitLabel,
  validateLogDraft,
  type LogDraft,
} from "../shelf/logForm";
import styles from "./LogPage.module.css";

const EMPTY_DRAFT: LogDraft = { startPage: "", endPage: "", memo: "" };

/** 카드의 책별 오류 문구 id (완독 체크의 aria-describedby, #94) */
const errorId = (userBookId: number) => `log-book-error-${userBookId}`;

/** 도서 정보를 불러오지 못한 책의 카드 제목 자리 문구 */
const BOOK_FALLBACK = "책 정보를 불러오지 못했습니다";
/** 도서 정보를 불러오지 못한 책의 쪽수·메모 시트 제목 */
const SHEET_FALLBACK_TITLE = "쪽수·메모 적기";

/**
 * 하루 기록 (/add, 기획서 4.4). 날짜 → 읽은 책(여러 권) → 책별 쪽수·메모(선택) → 꽂기 → 책장의 그 날로 이동.
 * 권마다 POST를 차례로 보내고, 일부가 실패하면 실패한 책만 남겨 "다시 꽂기"로 보낸다.
 */
export function LogPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  // 오늘은 화면을 연 시점 기준 (KST). 책장에서 넘긴 ?date는 오늘 이하의 실제 날짜일 때만 쓴다
  const [today] = useState(todayKst);
  const [date, setDate] = useState(() => parseReadDateParam(searchParams.get("date"), today) ?? today);
  // 고른 책 id (목록 순서대로 보내기 위해 Set으로 두고 보낼 때 목록 순서로 고른다)
  const [selected, setSelected] = useState<Set<number>>(() => new Set());
  const [drafts, setDrafts] = useState<Record<number, LogDraft>>({});
  // 이 기록과 함께 완독할 책 id (#94). 쪽수·메모(LogDraft)는 기록 고치기와 같이 쓰는 타입이라 따로 둔다
  const [finishing, setFinishing] = useState<Set<number>>(() => new Set());
  // 쪽수·메모를 적는 바텀 시트의 책 id. 시트는 한 번에 하나만 연다 (null이면 닫힘)
  const [sheetBookId, setSheetBookId] = useState<number | null>(null);
  // 책별 오류 문구 (입력 오류·서버 오류)
  const [bookErrors, setBookErrors] = useState<Record<number, string>>({});
  const [formError, setFormError] = useState("");
  const [notice, setNotice] = useState("");

  const reading = useMyBooks("READING");
  const paused = useMyBooks("PAUSED");
  const mutation = useCreateLogs();

  // 이번 방문에 아래 "다른 책 찾기"로 담은(또는 읽는 중으로 바꾼) 책. 서버 목록을 다시 받기 전에도 바로 보이고 골라진다 (#71)
  const [added, setAdded] = useState<MyBookItem[]>([]);
  const books = mergeLoggableBooks(added, reading.data?.items, paused.data?.items);
  const listError = reading.error ?? paused.error;
  const isListPending = reading.isPending || paused.isPending;
  const attribution = reading.data?.attribution ?? paused.data?.attribution;
  const yesterday = addDays(today, -1);
  const hasFailed = Object.keys(bookErrors).length > 0;

  // 서재에서 넘긴 ?book=은 목록을 다 받은 뒤 한 번만 반영한다 (렌더 중 상태 조정, effect 없이).
  // 한 번만 하므로 사용자가 선택을 풀어도 다시 골라지지 않는다. 잘못된 값·목록 오류면 무시하고 평소처럼 연다.
  // 골라진 책은 직접 고를 때처럼 쪽수·메모 시트도 연다
  const [bookParamApplied, setBookParamApplied] = useState(false);
  const [scrollTargetId, setScrollTargetId] = useState<number | null>(null);

  // 맨 위 검색창 (#71). 검색어가 있으면 목록 자리에 검색 결과를 보여 준다. 고른 책·쪽수·메모·꽂기 버튼은 전환과 상관없이 유지된다
  const [searchInput, setSearchInput] = useState("");
  const searchInputRef = useRef<HTMLInputElement>(null);
  // 목록을 받은 뒤에만 검색한다: 이미 목록에 있는 책은 서버에 보내지 않고 고르기 위해 목록이 필요하다
  const canSearch = !listError && !isListPending;
  const showResults = canSearch && isSearching(searchInput);
  if (!bookParamApplied && !isListPending) {
    setBookParamApplied(true);
    const picked = listError ? null : parseBookParam(searchParams.get("book"), books);
    if (picked !== null) {
      setSelected(new Set([picked]));
      setScrollTargetId(picked);
      setSheetBookId(picked);
    }
  }

  // 고른 책 카드가 화면에 붙을 때 한 번 가운데로 스크롤한다. 함수가 바뀌지 않아 다시 그려져도 다시 부르지 않는다
  const scrollToPicked = useCallback((el: HTMLLIElement | null) => {
    if (!el) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollIntoView({ block: "center", behavior: scrollBehaviorFor(reduce) });
  }, []);

  const toggleSet = (set: Set<number>, id: number) => {
    const next = new Set(set);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    return next;
  };

  const changeDate = (value: string) => {
    setDate(value);
    // 서버 오류(중복·이전 회독 등)는 날짜에 따라 달라지므로 날짜를 바꾸면 지운다
    setBookErrors({});
    setFormError("");
  };

  const toggleBook = (id: number) => {
    // 고르기만 한다. 쪽수·메모는 고른 카드의 요약 버튼으로 시트를 열어 적는다
    setSelected((prev) => toggleSet(prev, id));
    // 고르기를 풀면 완독 체크도 푼다 (다시 고를 때 체크가 남아 있지 않게)
    setFinishing((prev) => {
      const next = new Set(prev);
      next.delete(id);
      return next;
    });
    clearBookError(id);
  };

  const clearBookError = (id: number) => {
    setBookErrors((prev) => Object.fromEntries(Object.entries(prev).filter(([key]) => Number(key) !== id)));
  };

  // 검색 결과에서 고른 책(담기·고르기·다시 읽기·읽는 중으로 바꾸기 성공): 목록에 없으면 맨 앞에 넣고, 고른 상태로 만들고(토글하지 않음),
  // 검색어를 비워 목록으로 돌아간 뒤 그 카드로 스크롤한다 (목록이 다시 붙을 때 scrollToPicked가 불린다). 시트는 열지 않는다 (직접 고를 때와 같다)
  const pickFromFinder = (item: MyBookItem) => {
    const id = item.userBookId;
    setSearchInput("");
    if (!books.some((b) => b.userBookId === id)) {
      setAdded((prev) => [item, ...prev.filter((b) => b.userBookId !== id)]);
    }
    setSelected((prev) => new Set(prev).add(id));
    setBookErrors((prev) => Object.fromEntries(Object.entries(prev).filter(([key]) => Number(key) !== id)));
    setScrollTargetId(id);
  };

  // 검색어를 바꾸거나 지우면 예전 스크롤 대상(?book=·이전에 고른 책)을 잊는다. 목록으로 돌아올 때 엉뚱한 카드로 스크롤하지 않게
  const changeSearch = (value: string) => {
    setSearchInput(value);
    setScrollTargetId(null);
  };

  const clearSearch = () => {
    changeSearch("");
    // 지우기 버튼이 사라져 포커스를 잃지 않게 입력칸으로 옮긴다
    searchInputRef.current?.focus();
  };

  const updateDraft = (id: number, patch: Partial<LogDraft>) => {
    setDrafts((prev) => ({ ...prev, [id]: { ...(prev[id] ?? EMPTY_DRAFT), ...patch } }));
  };

  const submit = () => {
    if (mutation.isPending || selected.size === 0) return;
    setNotice("");
    // 시트에서 꽂았어도 결과(날짜 오류·서버 오류·일부 실패)는 화면에 나오므로 먼저 닫는다. 입력 오류면 아래에서 그 책 시트를 다시 연다
    setSheetBookId(null);
    // 자정을 넘겨 화면을 열어 두었을 수도 있어 보낼 때의 오늘로 다시 검사한다 (서버 FUTURE_READ_DATE가 마지막 안전망)
    if (!parseReadDateParam(date, todayKst())) {
      setFormError("읽은 날을 오늘이나 그 이전 날짜로 골라 주세요.");
      return;
    }
    setFormError("");

    const targets = books.filter((b) => selected.has(b.userBookId));
    const requests: CreateLogRequest[] = [];
    const inputErrors: Record<number, string> = {};
    for (const book of targets) {
      const result = validateLogDraft(drafts[book.userBookId] ?? EMPTY_DRAFT);
      if (result.ok) {
        requests.push({
          userBookId: book.userBookId,
          readDate: date,
          ...result.content,
          finished: finishing.has(book.userBookId),
        });
      } else {
        inputErrors[book.userBookId] = logDraftErrorMessage(result.error);
      }
    }
    if (Object.keys(inputErrors).length > 0) {
      // 입력 오류가 하나라도 있으면 아무것도 보내지 않고, 목록 순서로 오류가 난 첫 책의 시트를 연다
      setBookErrors(inputErrors);
      const firstError = targets.find((b) => b.userBookId in inputErrors);
      if (firstError) setSheetBookId(firstError.userBookId);
      return;
    }

    mutation.mutate(requests, {
      onSuccess: (results) => {
        const { succeeded, failed } = splitResults(results);
        if (failed.length === 0) {
          // 책장의 그 날로. replace라 뒤로 가기를 누르면 이 입력 화면이 아니라 원래 책장으로 간다
          navigate(`/?date=${date}`, { replace: true });
          return;
        }
        const done = new Set(succeeded);
        setSelected((prev) => new Set([...prev].filter((id) => !done.has(id))));
        setDrafts((prev) => Object.fromEntries(Object.entries(prev).filter(([id]) => !done.has(Number(id)))));
        setFinishing((prev) => new Set([...prev].filter((id) => !done.has(id))));
        setBookErrors(Object.fromEntries(failed.map((f) => [f.userBookId, logErrorMessage(f.error)])));
        setNotice(
          succeeded.length > 0
            ? `${succeeded.length}권을 꽂았습니다. 꽂지 못한 ${failed.length}권을 확인해 주세요.`
            : "꽂지 못했습니다. 책별 안내를 확인해 주세요.",
        );
      },
    });
  };

  const renderBook = (book: MyBookItem) => {
    const id = book.userBookId;
    const isSelected = selected.has(id);
    const draft = drafts[id] ?? EMPTY_DRAFT;
    const error = bookErrors[id];
    return (
      <li key={id} ref={id === scrollTargetId ? scrollToPicked : undefined}>
        <BookCard
          title={book.bookInfo?.title ?? null}
          author={book.bookInfo?.author ?? null}
          coverUrl={book.bookInfo?.coverUrl ?? null}
          detailUrl={book.detailUrl}
          colorSeed={book.itemId ?? id}
          fallbackText={BOOK_FALLBACK}
        >
          {book.status === "PAUSED" && <p className={styles.badge}>잠시 멈춤</p>}
          <button
            type="button"
            className={styles.pick}
            aria-pressed={isSelected}
            onClick={() => toggleBook(id)}
          >
            {isSelected ? "골랐습니다" : "이 책 고르기"}
          </button>

          {/* 고른 책: 적은 쪽수·메모 요약(없으면 "쪽수·메모 적기"). 누르면 그 책 시트를 다시 연다 */}
          {isSelected && (
            <button
              type="button"
              className={styles.more}
              aria-haspopup="dialog"
              onClick={() => setSheetBookId(id)}
            >
              {draftSummary(draft)}
            </button>
          )}

          {/* 기록하면서 완독 (#94). 완독일은 고른 날. 기록과 완독은 서버에서 한 번에 처리된다 */}
          {isSelected && (
            <label className={styles.finish}>
              <input
                type="checkbox"
                checked={finishing.has(id)}
                // 보내는 중에는 바꾸지 못하게 한다 (보낸 요청과 화면이 어긋나지 않게)
                disabled={mutation.isPending}
                aria-describedby={error ? errorId(id) : undefined}
                onChange={() => {
                  setFinishing((prev) => toggleSet(prev, id));
                  // 체크를 바꾸면 이전 서버 오류(예: "완독 체크를 빼 주세요")는 지운다 (리뷰 반영)
                  clearBookError(id);
                }}
              />
              <span>{finishLabel(date, today)}</span>
            </label>
          )}

          {error && (
            <p id={errorId(id)} className={styles.error} role="alert">
              {error}
            </p>
          )}
        </BookCard>
      </li>
    );
  };

  // 쪽수·메모 시트. 입력은 drafts에 바로 반영되므로 Esc·배경 탭으로 닫아도 적은 내용이 남는다
  const sheetBook = sheetBookId === null ? undefined : books.find((b) => b.userBookId === sheetBookId);
  const renderSheetForm = (id: number) => {
    const draft = drafts[id] ?? EMPTY_DRAFT;
    const error = bookErrors[id];
    return (
      <div className={styles.fields}>
        <div className={styles.pages}>
          <label className={styles.field}>
            <span className={styles.label}>시작 쪽</span>
            <input
              className={styles.input}
              inputMode="numeric"
              value={draft.startPage}
              onChange={(e) => updateDraft(id, { startPage: e.target.value })}
              autoComplete="off"
            />
          </label>
          <label className={styles.field}>
            <span className={styles.label}>끝 쪽</span>
            <input
              className={styles.input}
              inputMode="numeric"
              value={draft.endPage}
              onChange={(e) => updateDraft(id, { endPage: e.target.value })}
              autoComplete="off"
            />
          </label>
        </div>
        <p className={styles.hint}>시작 쪽과 끝 쪽을 모두 적으면 그날 읽은 쪽수가 표시됩니다.</p>
        <label className={styles.field}>
          <span className={styles.label}>
            메모 ({draft.memo.length}/{MEMO_MAX})
          </span>
          <textarea
            className={styles.textarea}
            value={draft.memo}
            onChange={(e) => updateDraft(id, { memo: e.target.value })}
            rows={3}
          />
        </label>
        {error && (
          <p className={styles.error} role="alert">
            {error}
          </p>
        )}
        <div className={styles.sheetActions}>
          <button type="button" className={styles.primary} disabled={submitDisabled} onClick={submit}>
            {submitText}
          </button>
          <button type="button" className={styles.button} onClick={() => setSheetBookId(null)}>
            닫기
          </button>
        </div>
        <p className={styles.hint}>적지 않아도 꽂을 수 있습니다.</p>
      </div>
    );
  };

  // 꽂기 버튼(화면 아래 고정·시트 안)은 같은 문구·같은 비활성 조건을 쓴다
  const submitDisabled = selected.size === 0 || mutation.isPending;
  const submitText = submitLabel({ count: selected.size, pending: mutation.isPending, retry: hasFailed });

  return (
    <>
      <main className={styles.page}>
        <h1 className={styles.heading}>오늘 읽은 책 꽂기</h1>
        <p className={styles.lead}>읽은 날과 책을 고르고 꽂아 주세요. 쪽수와 메모는 적지 않아도 됩니다.</p>

        <section className={styles.step} aria-labelledby="log-date-heading">
          <h2 className={styles.subheading} id="log-date-heading">
            읽은 날
          </h2>
          <div className={styles.dateRow}>
            <input
              className={styles.dateInput}
              type="date"
              aria-label="읽은 날"
              value={date}
              max={today}
              required
              onChange={(e) => changeDate(e.target.value)}
            />
            <button
              type="button"
              className={styles.chip}
              aria-pressed={date === today}
              onClick={() => changeDate(today)}
            >
              오늘
            </button>
            <button
              type="button"
              className={styles.chip}
              aria-pressed={date === yesterday}
              onClick={() => changeDate(yesterday)}
            >
              어제
            </button>
          </div>
          {parseReadDateParam(date, today) && <p className={styles.meta}>{formatMonthDay(date)}에 읽은 책을 꽂습니다.</p>}
        </section>

        {canSearch && (
          <div className={styles.searchBox} role="search">
            <svg className={styles.searchIcon} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} aria-hidden="true">
              <circle cx="11" cy="11" r="7" />
              <path d="M20 20l-4.5-4.5" />
            </svg>
            <input
              ref={searchInputRef}
              className={styles.searchInput}
              type="search"
              aria-label="책 찾기"
              placeholder="책 제목이나 저자로 찾기"
              value={searchInput}
              onChange={(e) => changeSearch(e.target.value)}
              enterKeyHint="search"
              autoComplete="off"
            />
            {searchInput.length > 0 && (
              <button type="button" className={styles.searchClear} aria-label="검색어 지우기" onClick={clearSearch}>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} aria-hidden="true">
                  <path d="M6 6l12 12M18 6L6 18" />
                </svg>
              </button>
            )}
          </div>
        )}

        {showResults ? (
          <BookFinder input={searchInput} books={books} onPick={pickFromFinder} />
        ) : (
          <section className={styles.step} aria-labelledby="log-books-heading">
            <h2 className={styles.subheading} id="log-books-heading">
              읽은 책
            </h2>
            {listError ? (
              <div className={styles.message} role="alert">
                {isUnauthorized(listError) ? (
                  <>
                    <p>로그인하면 기록할 수 있습니다.</p>
                    <a className={styles.button} href={LOGIN_URL}>
                      로그인하기
                    </a>
                  </>
                ) : (
                  <p>{errorMessage(listError)}</p>
                )}
              </div>
            ) : isListPending ? (
              <p className={styles.message} aria-live="polite">
                읽는 책을 불러오는 중입니다.
              </p>
            ) : books.length === 0 ? (
              <div className={styles.message}>
                <p>지금 읽는 책이 없습니다. 위에서 책을 찾아 담아 주세요.</p>
              </div>
            ) : (
              <ul className={styles.list}>{books.map(renderBook)}</ul>
            )}
          </section>
        )}

        <p className={styles.notice} aria-live="polite">
          {notice}
        </p>
        {formError && (
          <p className={styles.error} role="alert">
            {formError}
          </p>
        )}
        {mutation.error && (
          <p className={styles.error} role="alert">
            {logErrorMessage(mutation.error)}
          </p>
        )}

        {attribution && <Attribution attribution={attribution} />}

        <BottomSheet
          open={sheetBook !== undefined}
          onClose={() => setSheetBookId(null)}
          title={sheetBook?.bookInfo?.title ?? SHEET_FALLBACK_TITLE}
        >
          {sheetBook && renderSheetForm(sheetBook.userBookId)}
        </BottomSheet>
      </main>

      {/*
        고른 책이 있을 때만 보이는 꽂기 버튼. 하단 탭은 #root 맨 끝에 sticky로 붙어 있으므로 main 바로 뒤(탭 바로 위)에 두고 탭 높이만큼 띄워 sticky로 붙인다 (#62).
        스크롤 중에는 화면 아래에 붙고, 맨 끝에서는 제자리(탭 바로 위)에 놓여 마지막 카드·출처를 가리지 않는다
      */}
      {selected.size > 0 && (
        <div className={styles.submitBar}>
          <button type="button" className={styles.primary} disabled={submitDisabled} onClick={submit}>
            {submitText}
          </button>
        </div>
      )}
    </>
  );
}
