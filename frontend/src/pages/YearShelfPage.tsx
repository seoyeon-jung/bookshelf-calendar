import { Fragment, useState } from "react";
import { Link } from "react-router-dom";
import { errorMessage, isUnauthorized, LOGIN_URL } from "../api/errorMessage";
import { useYearShelf } from "../api/useYearShelf";
import type { YearShelf } from "../api/yearShelf";
import { MonthShelf } from "../components/yearShelf/MonthShelf";
import { ShareImagePanel } from "../components/yearShelf/ShareImagePanel";
import { YearBookCard } from "../components/yearShelf/YearBookCard";
import { todayKst } from "../shelf/date";
import { propKind, yearStats } from "../shelf/yearShelf";
import styles from "./YearShelfPage.module.css";

/** 선택한 선반: 1~12월 또는 달 모름 선반 */
type ShelfKey = number | "someday";

const cardId = (key: ShelfKey) => `year-shelf-card-${key}`;
const SHARE_PANEL_ID = "year-shelf-share-panel";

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
  const [selected, setSelected] = useState<ShelfKey | null>(null);
  // "이미지로 저장"을 누르면 같은 화면에서 공유 이미지 패널을 펼친다. 포커스는 버튼에 그대로 둔다 (디스클로저)
  const [shareOpen, setShareOpen] = useState(false);
  const canShare = data !== undefined && data.summary.totalFinished > 0;

  const toggle = (key: ShelfKey) => setSelected((current) => (current === key ? null : key));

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
            aria-expanded={shareOpen}
            aria-controls={SHARE_PANEL_ID}
            onClick={() => setShareOpen((open) => !open)}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              <path d="M12 4v11M7 10l5 5 5-5M5 20h14" />
            </svg>
            이미지로 저장
          </button>
        )}
      </div>

      {data && canShare && shareOpen && (
        <div id={SHARE_PANEL_ID}>
          <ShareImagePanel data={data} />
        </div>
      )}

      {data && (
        <section className={styles.frame} aria-label={`${year}년 월별 책장`}>
          {data.months.map(({ month, books }) => {
            const reading = month === 12 ? data.reading : [];
            const isSelected = selected === month;
            return (
              <Fragment key={month}>
                <MonthShelf
                  label={`${month}월`}
                  name={`${month}월 선반`}
                  books={books}
                  reading={reading}
                  prop={propKind(month)}
                  selected={isSelected}
                  cardId={cardId(month)}
                  onToggle={() => toggle(month)}
                />
                {isSelected && (
                  <YearBookCard id={cardId(month)} title={`${month}월`} books={books} reading={reading} />
                )}
              </Fragment>
            );
          })}

          {/* 달을 모르는 완독: 12월 아래 선반 하나. 이름은 화면에 표시하지 않는다. 책이 없으면 숨긴다 */}
          {data.someday.length > 0 && (
            <>
              <MonthShelf
                label={null}
                name="달을 모르는 완독"
                books={data.someday}
                prop={null}
                selected={selected === "someday"}
                cardId={cardId("someday")}
                onToggle={() => toggle("someday")}
              />
              {selected === "someday" && (
                <YearBookCard id={cardId("someday")} title={null} books={data.someday} />
              )}
            </>
          )}
        </section>
      )}

      {/* 하단 한 줄 + 출처 (YES24 약관 제6조 ③). 문구와 링크는 서버 응답의 attribution을 그대로 쓴다 */}
      {data && (
        <p className={styles.footnote}>
          <span>12월 선반 끝에 누운 책은 지금 읽고 있는 책입니다</span>
          <span aria-hidden="true">·</span>
          <a className={styles.footnoteLink} href={data.attribution.url} target="_blank" rel="noopener noreferrer">
            {data.attribution.text}
          </a>
        </p>
      )}
    </main>
  );
}
