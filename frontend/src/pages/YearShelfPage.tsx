import { useState } from "react";
import { Link } from "react-router-dom";
import { errorMessage, isUnauthorized, LOGIN_URL } from "../api/errorMessage";
import { useYearShelf } from "../api/useYearShelf";
import type { YearShelf } from "../api/yearShelf";
import { Attribution } from "../components/Attribution";
import { BottomSheet } from "../components/BottomSheet";
import { MonthShelf } from "../components/yearShelf/MonthShelf";
import { ShareImagePanel } from "../components/yearShelf/ShareImagePanel";
import { YearBookCard } from "../components/yearShelf/YearBookCard";
import { todayKst } from "../shelf/date";
import { yearSheetTitle, type YearShelfKey } from "../shelf/sheet";
import { propKind, yearStats } from "../shelf/yearShelf";
import styles from "./YearShelfPage.module.css";

/** 열린 바텀 시트 (#61): 공유 이미지 또는 선반 하나의 책 목록 */
type Sheet = { kind: "share" } | { kind: "shelf"; key: YearShelfKey };

/**
 * 숫자 카드 3개 (#58): 1행 올해 꽂은 책 | 다시 읽은 책, 2행 가장 많이 읽은 달(전체 너비, 동률이면 여러 달).
 * 스크린리더는 "이름 → 값" 순서로 읽고, 화면에는 값을 위에 크게 보여 준다.
 */
function Stats({ data }: { data: YearShelf }) {
  const stats = yearStats(data.summary);
  if (stats.empty) {
    return <p className={styles.summary}>기억나는 책 3권만 꽂아도 책장이 완성됩니다.</p>;
  }
  return (
    <dl className={styles.stats}>
      <div className={styles.stat}>
        <dt className={styles.statLabel}>올해 꽂은 책</dt>
        <dd className={styles.statValue}>{stats.total}</dd>
      </div>
      <div className={styles.stat}>
        <dt className={styles.statLabel}>다시 읽은 책</dt>
        <dd className={styles.statValue}>{stats.reread}</dd>
      </div>
      <div className={`${styles.stat} ${styles.statWide}`}>
        <dt className={styles.statLabel}>
          가장 많이 읽은 달{stats.mostReadCount && ` · ${stats.mostReadCount}`}
        </dt>
        <dd className={styles.statValue}>{stats.mostRead ?? "없음"}</dd>
      </div>
    </dl>
  );
}

/**
 * 연간 책장 (/year, #50, 기획서 4.8). 올해 1~12월 선반 12개 + 달 모름 선반.
 * 지금 읽는 책은 12월 선반 끝에 눕혀 두고, 책이 없는 달에는 소품을 둔다. 연도는 올해 고정 (KST).
 */
export function YearShelfPage() {
  // 올해는 화면을 연 시점 기준 (KST)
  const [year] = useState(() => Number(todayKst().slice(0, 4)));
  const { data, isPending, isError, error } = useYearShelf(year);
  // "이미지로 저장"·선반을 누르면 바텀 시트로 연다. 시트는 하나만 두고 내용만 바꾼다
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const canShare = data !== undefined && data.summary.totalFinished > 0;
  const selected = sheet?.kind === "shelf" ? sheet.key : null;

  const sheetTitle = sheet === null ? "" : sheet.kind === "share" ? "이미지로 저장" : yearSheetTitle(sheet.key, year);

  return (
    <main className={styles.page}>
      <h1 className={styles.title}>나의 {year} 책장</h1>
      <p className={styles.lead}>올해 다 읽은 책이 달마다 꽂힙니다. 12월 31일까지 계속 채울 수 있습니다.</p>

      {isError ? (
        <p className={styles.summary}>
          {isUnauthorized(error) ? (
            <>
              로그인하면 내 책장을 볼 수 있습니다. <a href={LOGIN_URL}>로그인하기</a>
            </>
          ) : (
            errorMessage(error)
          )}
        </p>
      ) : isPending ? (
        <p className={styles.summary}>책장을 불러오는 중입니다.</p>
      ) : (
        <Stats data={data} />
      )}

      <div className={styles.actions}>
        <Link to="/year/add" className={`${styles.action} ${styles.actionFilled}`}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
            <path d="M12 5v14M5 12h14" />
          </svg>
          올해 읽은 책 꽂기
        </Link>
        {/* 공유 이미지 (#54). 완독 0권이면 버튼 없이 위의 안내만 둔다 */}
        {canShare && (
          <button
            type="button"
            className={`${styles.action} ${styles.actionOutline}`}
            aria-haspopup="dialog"
            onClick={() => setSheet({ kind: "share" })}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              <path d="M12 4v11M7 10l5 5 5-5M5 20h14" />
            </svg>
            이미지로 저장
          </button>
        )}
      </div>

      {data && (
        <section className={styles.frame} aria-label={`${year}년 월별 책장`}>
          {data.months.map(({ month, books }) => {
            const reading = month === 12 ? data.reading : [];
            return (
              <MonthShelf
                key={month}
                label={`${month}월`}
                name={`${month}월 선반`}
                books={books}
                reading={reading}
                prop={propKind(month)}
                selected={selected === month}
                onOpen={() => setSheet({ kind: "shelf", key: month })}
              />
            );
          })}

          {/* 달을 모르는 완독: 12월 아래 선반 하나. 이름은 화면에 표시하지 않는다. 책이 없으면 숨긴다 */}
          {data.someday.length > 0 && (
            <MonthShelf
              label={null}
              name="달을 모르는 완독"
              books={data.someday}
              prop={null}
              selected={selected === "someday"}
              onOpen={() => setSheet({ kind: "shelf", key: "someday" })}
            />
          )}
        </section>
      )}

      {/* 하단 한 줄 + 출처 (YES24 약관 제6조 ③). 문구와 링크는 서버 응답의 attribution을 그대로 쓴다 */}
      {data && (
        <p className={styles.footnote}>
          <span>12월 끝에 누운 책은 지금 읽는 책입니다</span>
          <span aria-hidden="true">·</span>
          <a className={styles.footnoteLink} href={data.attribution.url} target="_blank" rel="noopener noreferrer">
            {data.attribution.text}
          </a>
        </p>
      )}

      {/* 바텀 시트 (#61). 책 목록 시트에도 출처를 둔다 (시트가 하단 출처를 가린다) */}
      <BottomSheet open={sheet !== null} onClose={() => setSheet(null)} title={sheetTitle}>
        {data && sheet?.kind === "share" && canShare && <ShareImagePanel data={data} />}
        {data && sheet?.kind === "shelf" && (
          <>
            {sheet.key === "someday" ? (
              <YearBookCard books={data.someday} />
            ) : (
              <YearBookCard
                books={data.months.find((m) => m.month === sheet.key)?.books ?? []}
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
