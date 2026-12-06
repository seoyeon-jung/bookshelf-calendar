import type { CalendarSpine } from "../../api/calendar";
import { DAY_NAMES, formatMonthDay, type GridCell } from "../../shelf/date";
import { weekRibbons } from "../../shelf/ribbons";
import { spineColorVar } from "../../shelf/spineSize";
import { Spine } from "./Spine";
import styles from "./WeekShelf.module.css";

/** 7권 이상이면 책등 사이 간격을 1px로 줄인다 */
const DENSE_FROM = 7;

type WeekShelfProps = {
  /** 이 주의 7칸 (일~토) */
  cells: GridCell[];
  /** 날짜 → 그날 책등 */
  spinesByDate: Map<string, CalendarSpine[]>;
  today: string;
  selected: string | null;
  /** 날짜를 누르면 호출. 부모가 그날 기록 시트를 연다. 이웃 달 날짜면 그 달로 이동한다 */
  onSelect: (date: string) => void;
};

/** 주간 선반 한 줄: 날짜 칸 7개 + 선반 판 + 색 실 */
export function WeekShelf({ cells, spinesByDate, today, selected, onSelect }: WeekShelfProps) {
  const days = cells.map((c) => ({
    ...c,
    spines: c.inMonth ? (spinesByDate.get(c.date) ?? []) : [],
  }));
  const { ribbons, laneCount } = weekRibbons(days);

  return (
    <div>
      <div className={styles.days}>
        {days.map((d, i) => {
          const future = d.date > today;
          // 이웃 달 날짜도 누를 수 있다 (누르면 그 달로 이동). 미래 날짜만 막는다
          const disabled = future;
          const classes = [
            styles.cell,
            !d.inMonth ? styles.outside : future ? styles.future : "",
            d.date === selected && d.inMonth ? styles.selected : "",
          ].join(" ");
          const numClass = [
            styles.num,
            d.inMonth && d.date === today ? styles.today : i === 0 ? styles.sunday : "",
          ].join(" ");
          return (
            <button
              key={d.date}
              type="button"
              className={classes}
              disabled={disabled}
              aria-pressed={d.inMonth && !future ? d.date === selected : undefined}
              aria-haspopup={disabled ? undefined : "dialog"}
              aria-label={`${formatMonthDay(d.date)} ${DAY_NAMES[i]}요일, ${d.spines.length}권`}
              onClick={() => onSelect(d.date)}
            >
              <span className={numClass}>{Number(d.date.slice(8))}</span>
              <span className={`${styles.spines} ${d.spines.length >= DENSE_FROM ? styles.dense : ""}`}>
                {d.spines.map((s) => (
                  <Spine key={`${s.userBookId}-${s.cycleNo}`} spine={s} />
                ))}
              </span>
            </button>
          );
        })}
      </div>
      <div className={styles.board} />
      <div className={styles.lanes} style={{ height: 6 + laneCount * 6 }}>
        {ribbons.map((r) => (
          <span
            key={`${r.userBookId}-${r.cycleNo}-${r.startCol}`}
            className={styles.ribbon}
            style={{
              top: 4 + r.lane * 6,
              left: `calc(${(r.startCol * 100) / 7}% + 8px)`,
              width: `calc(${(r.span * 100) / 7}% - 16px)`,
              backgroundColor: spineColorVar(r.color),
            }}
          />
        ))}
      </div>
    </div>
  );
}
