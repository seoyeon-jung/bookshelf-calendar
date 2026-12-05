import { Link, useSearchParams } from "react-router-dom";
import type { MyBookItem, UserBookStatus } from "../api/myBooks";
import { useMyBooks } from "../api/useMyBooks";
import { errorMessage, isUnauthorized, LOGIN_URL } from "../api/errorMessage";
import { Attribution } from "../components/Attribution";
import { BookCard } from "../components/BookCard";
import { isLoggableStatus, logLinkLabel } from "../shelf/logForm";
import { finishedLabel } from "../shelf/quickDone";
import styles from "./LibraryPage.module.css";

const STATUS_LABEL: Record<UserBookStatus, string> = {
  READING: "읽는 중",
  PAUSED: "멈춤",
  DONE: "완독",
  WISH: "읽고 싶은",
};

const FILTERS: { value: UserBookStatus | null; label: string }[] = [
  { value: null, label: "전체" },
  { value: "READING", label: STATUS_LABEL.READING },
  { value: "PAUSED", label: STATUS_LABEL.PAUSED },
  { value: "DONE", label: STATUS_LABEL.DONE },
  { value: "WISH", label: STATUS_LABEL.WISH },
];

/** URL의 ?status= 값이 아는 상태일 때만 쓴다 (모르는 값이면 전체) */
function parseStatus(value: string | null): UserBookStatus | undefined {
  return value !== null && value in STATUS_LABEL ? (value as UserBookStatus) : undefined;
}

/** 도서 정보가 없을 때 제목 자리에 보여 줄 문구. 기록과 링크는 그대로 둔다 */
function fallbackText(book: MyBookItem): string {
  if (book.source === "CUSTOM") return "직접 등록한 책";
  if (book.bookInfoUnavailableReason === "TEMPORARY") {
    return "책 정보를 불러오지 못했습니다. 잠시 후 다시 확인해 주세요.";
  }
  return "책 정보 없음";
}

function cycleText(book: MyBookItem): string | null {
  const cycle = book.currentCycle;
  if (!cycle) return null;
  const finished = cycle.finishedAt ? ` · ${finishedLabel(cycle.finishedAt, cycle.finishedPrecision)} 완독` : "";
  return `${cycle.cycleNo}회독${finished}`;
}

/** 내 서재 (/library). 상태 필터는 URL ?status=에 둬서 새로고침·뒤로 가기에도 유지된다 */
export function LibraryPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const status = parseStatus(searchParams.get("status"));
  const { data, error, isPending, isFetching } = useMyBooks(status);

  const selectFilter = (value: UserBookStatus | null) => {
    setSearchParams(value ? { status: value } : {}, { replace: true });
  };

  return (
    <main className={styles.page}>
      <h1 className={styles.heading}>서재</h1>
      <div className={styles.filters} role="group" aria-label="상태 필터">
        {FILTERS.map((filter) => (
          <button
            key={filter.label}
            type="button"
            className={styles.filter}
            aria-pressed={(filter.value ?? undefined) === status}
            onClick={() => selectFilter(filter.value)}
          >
            {filter.label}
          </button>
        ))}
      </div>

      {error ? (
        <div className={styles.message} role="alert">
          {isUnauthorized(error) ? (
            <>
              <p>로그인하면 내 서재를 볼 수 있습니다.</p>
              <a className={styles.loginButton} href={LOGIN_URL}>
                로그인하기
              </a>
            </>
          ) : (
            <p>{errorMessage(error)}</p>
          )}
        </div>
      ) : isPending ? (
        <p className={styles.message} aria-live="polite">
          불러오는 중…
        </p>
      ) : data.items.length === 0 ? (
        <p className={styles.message}>
          {status ? "이 상태의 책이 없습니다." : "서재에 담은 책이 없습니다."}
        </p>
      ) : (
        <section aria-busy={isFetching}>
          <ul className={styles.list}>
            {data.items.map((book) => {
              const cycle = cycleText(book);
              const title = book.bookInfo?.title ?? null;
              return (
                <li key={book.userBookId} className={styles.item}>
                  <BookCard
                    title={title}
                    // 서재는 내 기록이 중심이라 저자 줄을 일부러 숨긴다 (#68). 검색 화면 카드는 저자를 그대로 보여 준다
                    author={null}
                    coverUrl={book.bookInfo?.coverUrl ?? null}
                    detailUrl={book.detailUrl}
                    colorSeed={book.itemId ?? book.userBookId}
                    fallbackText={fallbackText(book)}
                  >
                    {/* 읽는 중·멈춘 책만 카드 전체를 덮는 링크로 하루 기록에 보낸다. 예스24 링크는 그 위에 따로 눌린다 */}
                    {isLoggableStatus(book.status) && (
                      <Link
                        className={styles.cardLink}
                        to={`/add?book=${book.userBookId}`}
                        aria-label={logLinkLabel(title)}
                      />
                    )}
                    <p className={styles.record}>
                      <span className={styles.status}>{STATUS_LABEL[book.status]}</span>
                      {cycle && <span>{cycle}</span>}
                    </p>
                  </BookCard>
                </li>
              );
            })}
          </ul>
          <Attribution attribution={data.attribution} />
        </section>
      )}
    </main>
  );
}
