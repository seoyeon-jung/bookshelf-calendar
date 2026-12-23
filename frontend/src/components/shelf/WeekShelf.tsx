import type { CSSProperties } from "react";
import type { CalendarSpine } from "../../api/calendar";
import { DAY_NAMES, formatMonthDay, type GridCell } from "../../shelf/date";
import { weekBooks, type DecorSpot, type LyingBook, type ShelfCell } from "../../shelf/lyingBooks";
import { spineColorVar, spineInkVar } from "../../shelf/spineSize";
import { ShelfDecor } from "../ShelfDecor";
import styles from "./WeekShelf.module.css";

/** 날짜 칸 + 그날 기록 (이웃 달 칸은 비어 있다) */
export type DayCell = GridCell & ShelfCell<CalendarSpine>;

type WeekShelfProps = {
  /** 이 주의 7칸 (일~토) */
  cells: DayCell[];
  /** 이 주의 빈 자리에 놓을 소품 */
  decor?: DecorSpot;
  today: string;
  selected: string | null;
  /** 날짜를 누르면 호출. 부모가 그날 기록 시트를 연다. 이웃 달 날짜면 그 달로 이동한다 */
  onSelect: (date: string) => void;
};

/** 책이 적은 주도 이만큼은 비워 둔다 (소품 높이, 날짜 버튼 높이) */
const MIN_LAYERS = 2;

/** 칸 번호 → 선반 왼쪽에서의 위치 (7칸으로 나눈 %) */
const colPercent = (cols: number) => `${(cols * 100) / 7}%`;

/**
 * 주간 선반 한 줄 (#106): 날짜 버튼 7개 위에 눕힌 책을 겹쳐 그린다.
 * 책은 누를 수 없는 장식이라(pointer-events: none) 어디를 눌러도 그 날짜 버튼이 눌린다.
 * 층에 못 놓은 책은 날짜 옆 "+N"으로 알리고, 날짜를 누르면 모두 나온다.
 */
export function WeekShelf({ cells, decor, today, selected, onSelect }: WeekShelfProps) {
  const { books, hidden } = weekBooks(cells);
  // 3층까지 쌓인 주만 높아진다. 제목을 두 줄로 쓰느라 책이 두꺼워도 한 달이 너무 길어지지 않게
  const layers = Math.max(MIN_LAYERS, ...books.map((b) => b.layer + 1));

  return (
    <div className={styles.week} style={{ "--layers": layers } as CSSProperties}>
      <div className={styles.days}>
        {cells.map((d, i) => {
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
              <span className={numClass}>{Number(d.date.slice(8))}</span>
              {hidden[i] > 0 && <span className={styles.more}>+{hidden[i]}</span>}
            </button>
          );
        })}
      </div>
      <div className={styles.books} aria-hidden="true">
        {decor && (
          <span className={styles.decor} style={{ left: colPercent(decor.startCol + decor.span / 2) }}>
            <ShelfDecor kind={decor.kind} />
          </span>
        )}
        {books.map((b) => (
          <Book key={`${b.spine.userBookId}-${b.spine.cycleNo}-${b.startCol}`} book={b} />
        ))}
      </div>
      <div className={styles.board} />
    </div>
  );
}

/** 눕힌 책 한 권. 제목은 두 줄까지, 하루짜리는 칸이 좁아 글자를 줄인다. 책 정보를 못 불러와도 색 책은 그린다 */
function Book({ book: { spine, startCol, span, layer } }: { book: LyingBook<CalendarSpine> }) {
  return (
    <span
      className={`${styles.book} ${span === 1 ? styles.oneDay : ""} ${spine.cycleNo >= 2 ? styles.reread : ""}`}
      style={{
        left: `calc(${colPercent(startCol)} + 1px)`,
        width: `calc(${colPercent(span)} - 2px)`,
        bottom: `calc(${layer} * var(--layer-height))`,
        color: spineInkVar(spine.color),
        backgroundColor: spineColorVar(spine.color),
      }}
    >
      <span className={styles.bookTitle}>{spine.title}</span>
      {span >= 3 && spine.cycleNo >= 2 && <span className={styles.cycle}>{spine.cycleNo}회독</span>}
    </span>
  );
}
