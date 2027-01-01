import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { errorMessage, isUnauthorized } from "../api/errorMessage";
import { useDeferredBookInfo } from "../api/useDeferredBookInfo";
import { useYearShelf } from "../api/useYearShelf";
import { Attribution } from "../components/Attribution";
import { BottomSheet } from "../components/BottomSheet";
import { LoginLink } from "../components/LoginLink";
import { ShareImagePanel } from "../components/yearShelf/ShareImagePanel";
import { YearBookCard } from "../components/yearShelf/YearBookCard";
import { YearCase } from "../components/yearShelf/YearCase";
import { todayKst } from "../shelf/date";
import { fillYearShelf, yearShelfPendingIds } from "../shelf/deferredInfo";
import { MIN_YEAR, isPastYear, parseYearParam, yearAddPath } from "../shelf/year";
import { yearSheetTitle, type YearShelfKey } from "../shelf/sheet";
import { yearLine } from "../shelf/yearShelf";
import styles from "./YearShelfPage.module.css";

/** 열린 바텀 시트 (#61): 공유 이미지 또는 선반 하나의 책 목록 */
type Sheet = { kind: "share" } | { kind: "shelf"; key: YearShelfKey };

/**
 * 연간 책장 (/year, #50, #141). 한 달이 한 칸인 책가도 책장에 책을 세워 꽂는다 (YearCase).
 * 연도는 주소의 ?year=, 없으면 올해 (KST, #119).
 */
export function YearShelfPage() {
  // 올해는 화면을 연 시점 기준 (KST)
  const [today] = useState(todayKst);
  const [params, setParams] = useSearchParams();
  const year = parseYearParam(params.get("year"), today);
  const past = isPastYear(year, today);
  // 올해는 하단 탭과 같은 주소(/year)로 둔다. replace라 넘겨 본 해마다 뒤로 가기가 쌓이지 않는다
  const showYear = (next: number) =>
    setParams(isPastYear(next, today) ? { year: String(next) } : {}, { replace: true });
  // #98 점진 로딩: 선반은 캐시에 있는 도서 정보만 담아 바로 그리고, 나머지(PENDING)는 10권씩 차례로 채운다
  const { data: raw, isPending, isError, error } = useYearShelf(year, { deferInfo: true });
  const { fills, settled } = useDeferredBookInfo(raw ? yearShelfPendingIds(raw) : []);
  const data = raw && fillYearShelf(raw, fills, settled);
  // "이미지로 저장"·선반을 누르면 바텀 시트로 연다. 시트는 하나만 두고 내용만 바꾼다
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const canShare = data !== undefined && data.summary.totalFinished > 0;
  // 공유 이미지에 책 제목이 들어가므로 도서 정보를 다 채운 뒤에 저장할 수 있다
  const infoReady = settled;
  const line = data && yearLine(data.summary);
  const selected = sheet?.kind === "shelf" ? sheet.key : null;

  const sheetTitle = sheet === null ? "" : sheet.kind === "share" ? "이미지로 저장" : yearSheetTitle(sheet.key, year);

  return (
    <main className={styles.page}>
      <div className={styles.yearNav}>
        <h1 className={styles.title}>{year} 책장</h1>
        <button
          type="button"
          className={styles.navButton}
          aria-label="이전 해"
          disabled={year <= MIN_YEAR}
          onClick={() => showYear(year - 1)}
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
            <path d="M15 6l-6 6 6 6" />
          </svg>
        </button>
        <button
          type="button"
          className={styles.navButton}
          aria-label="다음 해"
          disabled={!past}
          onClick={() => showYear(year + 1)}
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
            <path d="M9 6l6 6-6 6" />
          </svg>
        </button>
      </div>

      {isError ? (
        <p className={styles.summary}>
          {isUnauthorized(error) ? (
            <>
              로그인하면 내 책장을 볼 수 있습니다. <LoginLink>로그인하기</LoginLink>
            </>
          ) : (
            errorMessage(error)
          )}
        </p>
      ) : isPending ? (
        <p className={styles.summary}>책장을 불러오는 중입니다.</p>
      ) : canShare && line ? (
        <p className={styles.summary}>
          {past ? `${year}년에` : "올해"} <strong className={styles.total}>{line.total}</strong>
          {line.rest}
        </p>
      ) : (
        <p className={styles.summary}>기억나는 책 3권만 꽂아도 책장이 완성됩니다.</p>
      )}

      <div className={styles.actions}>
        {/* 공유 이미지 (#54). 완독 0권이면 버튼 없이 위의 안내만 둔다 */}
        {canShare && (
          <button
            type="button"
            className={`${styles.action} ${styles.actionFilled}`}
            aria-haspopup="dialog"
            disabled={!infoReady}
            onClick={() => setSheet({ kind: "share" })}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              <path d="M12 4v11M7 10l5 5 5-5M5 20h14" />
            </svg>
            {infoReady ? "이미지로 저장" : "책 정보 불러오는 중…"}
          </button>
        )}
        <Link to={yearAddPath(year)} className={`${styles.action} ${canShare ? styles.actionPlain : styles.actionFilled}`}>
          읽은 책 추가
        </Link>
      </div>

      {data && (
        <section className={styles.shelves} aria-label={`${year}년 월별 책장`}>
          <YearCase data={data} selected={selected} onOpen={(key) => setSheet({ kind: "shelf", key })} />
        </section>
      )}

      {data && data.reading.length > 0 && <p className={styles.footnote}>책갈피가 꽂힌 책은 지금 읽는 책입니다</p>}
      {/* 출처 (YES24 약관 제6조 ③). 문구와 링크는 서버 응답의 attribution을 그대로 쓴다 */}
      {data && (
        <div className={styles.attribution}>
          <Attribution attribution={data.attribution} />
        </div>
      )}

      {/* 바텀 시트 (#61). 책 목록 시트에도 출처를 둔다 (시트가 하단 출처를 가린다) */}
      <BottomSheet open={sheet !== null} onClose={() => setSheet(null)} title={sheetTitle}>
        {data && sheet?.kind === "share" && canShare && <ShareImagePanel data={data} />}
        {data && sheet?.kind === "shelf" && (
          <>
            {sheet.key === "someday" ? (
              <YearBookCard books={data.someday} onSaved={() => setSheet(null)} />
            ) : (
              <YearBookCard
                books={data.months.find((m) => m.month === sheet.key)?.books ?? []}
                onSaved={() => setSheet(null)}
                reading={sheet.key === 12 ? data.reading : []}
              />
            )}
            <Attribution attribution={data.attribution} />
          </>
        )}
      </BottomSheet>
    </main>
  );
}
