import { addDays } from "../../shelf/date";
import styles from "./LogDateRow.module.css";

/** 읽은 날 고르기: 날짜 입력 + 오늘·어제 (#109). 기록 팝업과 기록 화면이 함께 쓴다. 미래 날짜는 고를 수 없다 */
export function LogDateRow({ date, today, onChange }: { date: string; today: string; onChange: (date: string) => void }) {
  const yesterday = addDays(today, -1);
  return (
    <div className={styles.dateRow}>
      <input
        className={styles.dateInput}
        type="date"
        aria-label="읽은 날"
        value={date}
        max={today}
        required
        onChange={(e) => onChange(e.target.value)}
      />
      <button type="button" className={styles.chip} aria-pressed={date === today} onClick={() => onChange(today)}>
        오늘
      </button>
      <button type="button" className={styles.chip} aria-pressed={date === yesterday} onClick={() => onChange(yesterday)}>
        어제
      </button>
    </div>
  );
}
