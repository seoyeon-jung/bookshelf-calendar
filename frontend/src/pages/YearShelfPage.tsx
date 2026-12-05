import { Fragment, useState } from "react";
import { Link } from "react-router-dom";
import { errorMessage, isUnauthorized, LOGIN_URL } from "../api/errorMessage";
import { useYearShelf } from "../api/useYearShelf";
import type { YearShelf } from "../api/yearShelf";
import { Attribution } from "../components/Attribution";
import { MonthShelf } from "../components/yearShelf/MonthShelf";
import { ShareImagePanel } from "../components/yearShelf/ShareImagePanel";
import { YearBookCard } from "../components/yearShelf/YearBookCard";
import { todayKst } from "../shelf/date";
import { propKind, yearSummary } from "../shelf/yearShelf";
import styles from "./YearShelfPage.module.css";

/** 선택한 선반: 1~12월 또는 달 모름 선반 */
type ShelfKey = number | "someday";

const cardId = (key: ShelfKey) => `year-shelf-card-${key}`;

function Summary({ data }: { data: YearShelf }) {
  const text = yearSummary(data.summary);
  if (text.empty) {
    return <p className={styles.summary}>기억나는 책 3권만 꽂아도 책장이 완성됩니다.</p>;
  }
  return (
    <p className={styles.summary}>
      <b>{text.total}</b>을 완독했습니다
      {text.mostRead && (
        <>
          {" · "}가장 많이 읽은 달 <b>{text.mostRead}</b>
        </>
      )}
      {text.reread && <> · {text.reread}</>}
    </p>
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

  const toggle = (key: ShelfKey) => setSelected((current) => (current === key ? null : key));

  return (
    <main className={styles.page}>
      <h1 className={styles.title}>나의 {year} 책장</h1>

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
        <Summary data={data} />
      )}

      <Link to="/year/add" className={styles.addLink}>
        올해 읽은 책 꽂기
      </Link>

      {/* 공유 이미지 (#54). 완독 0권이면 버튼 없이 위의 안내만 둔다 */}
      {data && data.summary.totalFinished > 0 && <ShareImagePanel data={data} />}

      {data && (
        <div className={styles.shelves}>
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
        </div>
      )}

      {data && (
        <div className={styles.attribution}>
          <Attribution attribution={data.attribution} />
        </div>
      )}
    </main>
  );
}
