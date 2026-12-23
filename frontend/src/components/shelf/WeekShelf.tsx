import type { CalendarSpine } from "../../api/calendar";
import { DAY_NAMES, formatMonthDay, type GridCell } from "../../shelf/date";
import { dayBooks, standingHeight, TITLE_COLUMN, titleColumns, type DecorSpot } from "../../shelf/dayBooks";
import { spineColorVar, spineInkVar } from "../../shelf/spineSize";
import { ShelfDecor } from "../ShelfDecor";
import styles from "./WeekShelf.module.css";

/** 날짜 칸 + 그날 기록 (이웃 달 칸은 비어 있다) */
export type DayCell = GridCell & { spines: CalendarSpine[] };

type WeekShelfProps = {
  /** 이 주의 7칸 (일~토) */
  cells: DayCell[];
  /** 날짜 칸 안쪽 너비(px). 책 두께를 여기에 맞춘다 */
  cellWidth: number;
  /** 이 주의 빈 자리에 놓을 소품 */
  decor?: DecorSpot;
  today: string;
  selected: string | null;
  /** 날짜를 누르면 호출. 부모가 그날 기록 시트를 연다. 이웃 달 날짜면 그 달로 이동한다 */
  onSelect: (date: string) => void;
};

/**
 * 주간 선반 한 줄 (#106): 하루가 한 칸이고, 그날 읽은 책을 읽은 쪽수만큼 두껍게 세워 꽂는다.
 * 칸 전체가 버튼이다 (책은 14px까지 얇아져 책마다 터치 영역 44px을 줄 수 없다). 못 꽂은 책은 날짜 옆 "+N"
 */
export function WeekShelf({ cells, cellWidth, decor, today, selected, onSelect }: WeekShelfProps) {
  return (
    <div className={styles.week}>
      <div className={styles.days}>
        {cells.map((d, i) => {
          const future = d.date > today;
          // 이웃 달 날짜도 누를 수 있다 (누르면 그 달로 이동). 미래 날짜만 막는다
          const disabled = future;
          const { shown, hidden } = dayBooks(d.spines, cellWidth);
          const classes = [
            styles.cell,
            !d.inMonth ? styles.outside : future ? styles.future : "",
            d.date === selected && d.inMonth ? styles.selected : "",
          ].join(" ");
          const numClass = [
            styles.num,
            d.spines.length > 0 ? styles.hasBooks : "",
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
              <span className={styles.head}>
                <span className={numClass}>{Number(d.date.slice(8))}</span>
                {hidden > 0 && <span className={styles.more}>+{hidden}</span>}
              </span>
              <span className={styles.books}>
                {shown.map((b) => (
                  <Book key={`${b.spine.userBookId}-${b.spine.cycleNo}`} spine={b.spine} width={b.width} />
                ))}
              </span>
            </button>
          );
        })}
      </div>
      {decor && (
        <span className={styles.decor} style={{ left: `${((decor.startCol + decor.span / 2) * 100) / 7}%` }}>
          <ShelfDecor kind={decor.kind} />
        </span>
      )}
      <div className={styles.board} />
    </div>
  );
}

/** 세워 꽂은 책 한 권. 제목은 실제 책등처럼 세로로 쓴다. 책 정보를 못 불러와도 색 책은 그린다 */
function Book({ spine, width }: { spine: CalendarSpine; width: number }) {
  return (
    <span
      className={`${styles.book} ${spine.cycleNo >= 2 ? styles.reread : ""}`}
      style={{
        width,
        height: standingHeight(spine.heightLevel),
        color: spineInkVar(spine.color),
        backgroundColor: spineColorVar(spine.color),
      }}
    >
      <span className={styles.bookTitle} style={{ maxWidth: titleColumns(width) * TITLE_COLUMN }}>
        {spine.title}
      </span>
    </span>
  );
}
