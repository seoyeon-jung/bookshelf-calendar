import { useCallback, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { errorMessage, isUnauthorized, LOGIN_URL, logErrorMessage } from "../api/errorMessage";
import type { CreateLogRequest } from "../api/logs";
import type { MyBookItem } from "../api/myBooks";
import { useCreateLogs } from "../api/useCreateLogs";
import { useMyBooks } from "../api/useMyBooks";
import { Attribution } from "../components/Attribution";
import { BookCard } from "../components/BookCard";
import { addDays, formatMonthDay, todayKst } from "../shelf/date";
import {
  logDraftErrorMessage,
  MEMO_MAX,
  orderLoggableBooks,
  parseBookParam,
  parseReadDateParam,
  scrollBehaviorFor,
  splitResults,
  validateLogDraft,
  type LogDraft,
} from "../shelf/logForm";
import styles from "./LogPage.module.css";

const EMPTY_DRAFT: LogDraft = { startPage: "", endPage: "", memo: "" };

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
  const [expanded, setExpanded] = useState<Set<number>>(() => new Set());
  // 책별 오류 문구 (입력 오류·서버 오류)
  const [bookErrors, setBookErrors] = useState<Record<number, string>>({});
  const [formError, setFormError] = useState("");
  const [notice, setNotice] = useState("");

  const reading = useMyBooks("READING");
  const paused = useMyBooks("PAUSED");
  const mutation = useCreateLogs();

  const books = orderLoggableBooks(reading.data?.items, paused.data?.items);
  const listError = reading.error ?? paused.error;
  const isListPending = reading.isPending || paused.isPending;
  const attribution = reading.data?.attribution ?? paused.data?.attribution;
  const yesterday = addDays(today, -1);
  const hasFailed = Object.keys(bookErrors).length > 0;

  // 서재에서 넘긴 ?book=은 목록을 다 받은 뒤 한 번만 반영한다 (렌더 중 상태 조정, effect 없이).
  // 한 번만 하므로 사용자가 선택을 풀어도 다시 골라지지 않는다. 잘못된 값·목록 오류면 무시하고 평소처럼 연다
  const [bookParamApplied, setBookParamApplied] = useState(false);
  const [scrollTargetId, setScrollTargetId] = useState<number | null>(null);
  if (!bookParamApplied && !isListPending) {
    setBookParamApplied(true);
    const picked = listError ? null : parseBookParam(searchParams.get("book"), books);
    if (picked !== null) {
      setSelected(new Set([picked]));
      setScrollTargetId(picked);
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
    setSelected((prev) => toggleSet(prev, id));
    setBookErrors((prev) => Object.fromEntries(Object.entries(prev).filter(([key]) => Number(key) !== id)));
  };

  const updateDraft = (id: number, patch: Partial<LogDraft>) => {
    setDrafts((prev) => ({ ...prev, [id]: { ...(prev[id] ?? EMPTY_DRAFT), ...patch } }));
  };

  const submit = () => {
    if (mutation.isPending || selected.size === 0) return;
    setNotice("");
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
        requests.push({ userBookId: book.userBookId, readDate: date, ...result.content });
      } else {
        inputErrors[book.userBookId] = logDraftErrorMessage(result.error);
      }
    }
    if (Object.keys(inputErrors).length > 0) {
      // 입력 오류가 하나라도 있으면 아무것도 보내지 않고 그 책의 입력란을 펼친다
      setBookErrors(inputErrors);
      setExpanded((prev) => new Set([...prev, ...Object.keys(inputErrors).map(Number)]));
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
    const isExpanded = expanded.has(id);
    const draft = drafts[id] ?? EMPTY_DRAFT;
    const error = bookErrors[id];
    const fieldId = `log-${id}`;
    return (
      <li key={id} ref={id === scrollTargetId ? scrollToPicked : undefined}>
        <BookCard
          title={book.bookInfo?.title ?? null}
          author={book.bookInfo?.author ?? null}
          coverUrl={book.bookInfo?.coverUrl ?? null}
          detailUrl={book.detailUrl}
          colorSeed={book.itemId ?? id}
          fallbackText="책 정보를 불러오지 못했습니다"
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

          {isSelected && (
            <>
              <button
                type="button"
                className={styles.more}
                aria-expanded={isExpanded}
                aria-controls={`${fieldId}-fields`}
                onClick={() => setExpanded((prev) => toggleSet(prev, id))}
              >
                {isExpanded ? "쪽수·메모 접기" : "쪽수·메모 더하기"}
              </button>
              {isExpanded && (
                <div className={styles.fields} id={`${fieldId}-fields`}>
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
                  <p className={styles.hint}>시작 쪽과 끝 쪽을 모두 적으면 책등 두께에 반영됩니다.</p>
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
                </div>
              )}
            </>
          )}

          {error && (
            <p className={styles.error} role="alert">
              {error}
            </p>
          )}
        </BookCard>
      </li>
    );
  };

  return (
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
            <p>지금 읽는 책이 없습니다. 검색에서 책을 담아 주세요.</p>
            <Link className={styles.button} to="/search">
              책 검색하기
            </Link>
          </div>
        ) : (
          <ul className={styles.list}>{books.map(renderBook)}</ul>
        )}
      </section>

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

      {books.length > 0 && (
        <div className={styles.actions}>
          <button
            type="button"
            className={styles.primary}
            disabled={selected.size === 0 || mutation.isPending}
            onClick={submit}
          >
            {mutation.isPending
              ? "꽂는 중…"
              : selected.size === 0
                ? "책을 골라 주세요"
                : `${selected.size}권 ${hasFailed ? "다시 꽂기" : "꽂기"}`}
          </button>
        </div>
      )}

      {attribution && <Attribution attribution={attribution} />}
    </main>
  );
}
