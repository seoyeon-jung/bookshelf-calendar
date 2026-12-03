import type { BookSearchAttribution } from "../../api/books";
import type { CalendarSpine } from "../../api/calendar";
import { Attribution } from "../Attribution";
import { DAY_NAMES, dayOfWeek, formatMonthDay } from "../../shelf/date";
import { MiniSpine } from "./Spine";
import styles from "./SelectedDayCard.module.css";

type SelectedDayCardProps = {
  date: string;
  /** 오늘 이후 날짜 (미래 달로 넘겼을 때) */
  future?: boolean;
  spines: CalendarSpine[];
  /** 출처 표기 (캘린더 응답). 책이 있는 날에만 카드 하단에 보여 준다 */
  attribution?: BookSearchAttribution;
};

/** 선택한 날 카드: 그날 펼친 책 목록, 기록이 없으면 안내 문구 */
export function SelectedDayCard({ date, future = false, spines, attribution }: SelectedDayCardProps) {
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
                {s.pagesRead !== null && <span className={styles.sub}>{s.pagesRead}쪽</span>}
              </div>
              {s.detailUrl && (
                <a className={styles.link} href={s.detailUrl} target="_blank" rel="noopener noreferrer">
                  예스24에서 보기
                </a>
              )}
              {s.cycleNo >= 2 && <span className={styles.badge}>{s.cycleNo}회독</span>}
            </li>
          ))}
        </ul>
      )}
      {spines.length > 0 && attribution && <Attribution attribution={attribution} />}
    </section>
  );
}
