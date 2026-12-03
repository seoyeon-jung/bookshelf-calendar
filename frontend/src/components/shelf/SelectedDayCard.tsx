import type { CalendarSpine } from "../../api/calendar";
import { DAY_NAMES, dayOfWeek, formatMonthDay } from "../../shelf/date";
import { MiniSpine } from "./Spine";
import styles from "./SelectedDayCard.module.css";

type SelectedDayCardProps = {
  date: string;
  /** 오늘 이후 날짜 (미래 달로 넘겼을 때) */
  future?: boolean;
  spines: CalendarSpine[];
  /** 저자 표시용. 지금은 mock, API 연결 때 도서 정보 조회 결과로 바꾼다 */
  authorOf: (userBookId: number) => string | null;
};

/** 선택한 날 카드: 그날 펼친 책 목록, 기록이 없으면 안내 문구 */
export function SelectedDayCard({ date, future = false, spines, authorOf }: SelectedDayCardProps) {
  return (
    <section className={styles.card} aria-live="polite">
      <div className={styles.head}>
        <h2 className={styles.title}>
          {formatMonthDay(date)} ({DAY_NAMES[dayOfWeek(date)]})
        </h2>
        {spines.length > 0 && <span className={styles.count}>{spines.length}권을 펼쳤습니다</span>}
      </div>
      {spines.length === 0 ? (
        <p className={styles.empty}>{future ? "아직 오지 않은 날입니다." : "이날은 기록이 없습니다."}</p>
      ) : (
        <ul className={styles.list}>
          {spines.map((s) => (
            <li key={`${s.userBookId}-${s.cycleNo}`} className={styles.item}>
              <MiniSpine color={s.color} reread={s.cycleNo >= 2} />
              <div className={styles.body}>
                <span className={styles.bookTitle}>{s.title ?? "도서 정보를 불러오지 못했습니다"}</span>
                <span className={styles.sub}>
                  {[authorOf(s.userBookId), s.pagesRead !== null ? `${s.pagesRead}쪽` : null]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
              </div>
              {s.cycleNo >= 2 && <span className={styles.badge}>{s.cycleNo}회독</span>}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
