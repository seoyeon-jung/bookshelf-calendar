import type { CalendarSpine } from "../../api/calendar";
import { DAY_NAMES, formatMonthDay, type GridCell } from "../../shelf/date";
import { cellDepth, weekCells, type DecorSpot } from "../../shelf/bookCase";
import { dayBooks, dayCoverWidth, weekHeight } from "../../shelf/dayBooks";
import { fitDecor } from "../../shelf/decor";
import { CaseCell } from "../CaseCell";
import { ShelfCover } from "../ShelfCover";
import { ShelfDecor } from "../ShelfDecor";
import styles from "./WeekShelf.module.css";

/** 날짜 칸 + 그날 기록 (이웃 달 칸은 비어 있다) */
export type DayCell = GridCell & { spines: CalendarSpine[] };

type WeekShelfProps = {
  /** 이 주의 7칸 (일~토) */
  cells: DayCell[];
  /** 날짜 칸 안쪽 너비(px). 표지 폭을 여기에 맞춘다 */
  cellWidth: number;
  /** 책장 안에서 이 줄의 세로 위치 (0 = 위, 1 = 아래). 칸의 천장·바닥이 보이는 정도를 정한다 */
  position: number;
  /** 이 주의 빈 칸에 놓을 캐릭터·소품 */
  decor: DecorSpot[];
  today: string;
  selected: string | null;
  /** 날짜를 누르면 호출. 부모가 그날 기록 시트를 연다. 이웃 달 날짜면 그 달로 이동한다 */
  onSelect: (date: string) => void;
};

/** 빈 칸 소품의 최대 높이(px) */
const DECOR_HEIGHT = 92;
/** 소품 위에 비워 두는 높이(px): 날짜 숫자(위 22px)를 가리지 않는다 */
const DECOR_TOP = 32;

/**
 * 책가도 책장의 한 줄 = 한 주 (#106, #141, #153): 하루가 한 자리이고, 그날 읽은 책의 앞표지를 같은 크기로 2권까지 쌓는다.
 * 뒤에 칸(CaseCell)을 그리고 그 위에 날짜 버튼 7개를 놓는다. 날짜 자리 전체가 버튼이다
 * (표지 폭이 약 43px라 책마다 터치 영역 44px을 줄 수 없다). 못 꽂은 책은 날짜 옆 "+N"
 */
export function WeekShelf({ cells, cellWidth, position, decor, today, selected, onSelect }: WeekShelfProps) {
  const height = weekHeight(cells, cellWidth);
  const coverWidth = dayCoverWidth(cellWidth);
  return (
    <div className={styles.week} style={{ gridTemplateRows: height }}>
      {weekCells(cells).map((c) => {
        const spot = c.empty ? decor.find((d) => d.startCol === c.startCol) : undefined;
        // 칸 폭 = 날짜 칸 span개 + 그 사이의 틀(6px)
        const size = spot && fitDecor(spot.kind, c.span * (cellWidth + 6) - 12, Math.min(DECOR_HEIGHT, height - DECOR_TOP));
        return (
          <CaseCell
            key={c.startCol}
            depth={cellDepth((c.startCol + c.span / 2) / 7, position)}
            className={styles.box}
            style={{ gridColumn: `${c.startCol + 1} / span ${c.span}` }}
          >
            {spot && size && (
              <span className={styles.decor}>
                <ShelfDecor kind={spot.kind} height={size.height} />
              </span>
            )}
          </CaseCell>
        );
      })}
      {cells.map((d, i) => {
        const future = d.date > today;
        const { shown, hidden } = dayBooks(d.spines);
        const continued = d.spines.filter((s) => s.continuesFromPrevDay).length;
        const isSelected = d.date === selected && d.inMonth;
        return (
          <button
            key={d.date}
            type="button"
            className={`${styles.day} ${isSelected ? styles.selected : ""}`}
            style={{ gridColumn: i + 1 }}
            // 이웃 달 날짜도 누를 수 있다 (누르면 그 달로 이동). 미래 날짜만 막는다
            disabled={future}
            aria-pressed={d.inMonth && !future ? isSelected : undefined}
            aria-haspopup={future ? undefined : "dialog"}
            aria-label={`${formatMonthDay(d.date)} ${DAY_NAMES[i]}요일, ${d.spines.length}권${continued > 0 ? `, 이어 읽는 책 ${continued}권` : ""}`}
            onClick={() => onSelect(d.date)}
          >
            <span className={`${styles.head} ${!d.inMonth || future ? styles.faded : ""}`}>
              <span className={`${styles.num} ${d.inMonth && d.date === today ? styles.today : i === 0 ? styles.sunday : ""}`}>
                {Number(d.date.slice(8))}
              </span>
              {hidden > 0 && <span className={styles.more}>+{hidden}</span>}
            </span>
            <span className={styles.books}>
              {shown.map((spine) => (
                <ShelfCover
                  key={`${spine.userBookId}-${spine.cycleNo}`}
                  coverUrl={spine.coverUrl}
                  title={spine.title}
                  color={spine.color}
                  width={coverWidth}
                  reread={spine.cycleNo >= 2}
                  continued={spine.continuesFromPrevDay ? (spine.continuesToNextDay ? "next" : "last") : undefined}
                />
              ))}
            </span>
          </button>
        );
      })}
    </div>
  );
}
