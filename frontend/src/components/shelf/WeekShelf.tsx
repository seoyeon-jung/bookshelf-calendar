import type { CalendarSpine } from "../../api/calendar";
import type { ShelfBook } from "../../api/yearShelf";
import { DAY_NAMES, formatMonthDay, type GridCell } from "../../shelf/date";
import { cellDepth, weekCells, type DecorSpot } from "../../shelf/bookCase";
import type { useSpineImages } from "../../hooks/useSpineImages";
import { dayBooks, daySpine } from "../../shelf/dayBooks";
import { fitDecor } from "../../shelf/decor";
import { CaseCell } from "../CaseCell";
import { ShelfDecor } from "../ShelfDecor";
import { MonthSpine } from "./MonthSpine";
import styles from "./WeekShelf.module.css";

/** 날짜 칸 + 그날 꽂힌 책: 하루 기록, 그다음 하루 기록 없이 완독해 이 칸에 꽂은 책 (#157). 이웃 달 칸은 비어 있다 */
export type DayCell = GridCell & { spines: (CalendarSpine | ShelfBook)[] };

/** 하루 기록인지. 아니면 화면이 자리를 정해 꽂은 완독 책이다 */
const isLog = (book: CalendarSpine | ShelfBook): book is CalendarSpine => "logId" in book;

type SpineImages = ReturnType<typeof useSpineImages>;

type WeekShelfProps = {
  /** 이 주의 7칸 (일~토) */
  cells: DayCell[];
  /** 날짜 칸 안쪽 너비(px). 꽂을 권수를 여기에 맞춘다 */
  cellWidth: number;
  /** 책장 안에서 이 줄의 세로 위치 (0 = 위, 1 = 아래). 칸의 천장·바닥이 보이는 정도를 정한다 */
  position: number;
  /** 이 주의 빈 칸에 놓을 캐릭터·소품 */
  decor: DecorSpot[];
  /** 책등 이미지를 불러온 결과. 같은 책이 여러 주에 나오므로 화면이 하나로 들고 있다 */
  images: SpineImages;
  today: string;
  selected: string | null;
  /** 날짜를 누르면 호출. 부모가 그날 기록 시트를 연다. 이웃 달 날짜면 그 달로 이동한다 */
  onSelect: (date: string) => void;
};

/** 빈 칸 소품의 최대 높이(px). 날짜 숫자(위 22px)를 가리지 않는다 */
const DECOR_HEIGHT = 92;

/**
 * 책가도 책장의 한 줄 = 한 주 (#106, #141, #153): 하루가 한 자리이고, 그날 읽은 책을 실제 책등 이미지로 세워 꽂는다.
 * 뒤에 칸(CaseCell)을 그리고 그 위에 날짜 버튼 7개를 놓는다. 날짜 자리 전체가 버튼이다
 * (책은 10px까지 얇아져 책마다 터치 영역 44px을 줄 수 없다). 못 꽂은 책은 날짜 옆 "+N"
 */
export function WeekShelf({ cells, cellWidth, position, decor, images, today, selected, onSelect }: WeekShelfProps) {
  return (
    <div className={styles.week}>
      {weekCells(cells).map((c) => {
        const spot = c.empty ? decor.find((d) => d.startCol === c.startCol) : undefined;
        // 칸 폭 = 날짜 칸 span개 + 그 사이의 틀(6px)
        const size = spot && fitDecor(spot.kind, c.span * (cellWidth + 6) - 12, DECOR_HEIGHT);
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
        const { shown, hidden } = dayBooks(
          d.spines.map((spine) => ({ spine, ...daySpine(spine.spineUrl, images.stateOf(spine.spineUrl)) })),
          cellWidth,
        );
        const continued = d.spines.filter((s) => isLog(s) && s.continuesFromPrevDay).length;
        const undated = d.spines.filter((s) => !isLog(s)).length;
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
            aria-label={`${formatMonthDay(d.date)} ${DAY_NAMES[i]}요일, ${d.spines.length}권${continued > 0 ? `, 이어 읽는 책 ${continued}권` : ""}${undated > 0 ? `, 하루 기록 없이 완독한 책 ${undated}권` : ""}`}
            onClick={() => onSelect(d.date)}
          >
            <span className={`${styles.head} ${!d.inMonth || future ? styles.faded : ""}`}>
              <span className={`${styles.num} ${d.inMonth && d.date === today ? styles.today : i === 0 ? styles.sunday : ""}`}>
                {Number(d.date.slice(8))}
              </span>
              {hidden > 0 && <span className={styles.more}>+{hidden}</span>}
            </span>
            <span className={styles.books}>
              {shown.map(({ spine }) => (
                <Book key={`${spine.userBookId}-${spine.cycleNo}`} spine={spine} images={images} />
              ))}
            </span>
          </button>
        );
      })}
    </div>
  );
}

/** 책 한 권과 '이어 읽는 중' 띠 */
function Book({ spine, images }: { spine: CalendarSpine | ShelfBook; images: SpineImages }) {
  return (
    <span className={styles.book}>
      <MonthSpine book={spine} images={images} />
      {isLog(spine) && spine.continuesFromPrevDay && <span className={`${styles.continued} ${spine.continuesToNextDay ? "" : styles.last}`} />}
    </span>
  );
}
