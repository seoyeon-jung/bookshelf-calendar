import type { CalendarSpine } from "../../api/calendar";
import { DAY_NAMES, formatMonthDay, type GridCell } from "../../shelf/date";
import { cellDepth, weekCells, type DecorSpot } from "../../shelf/bookCase";
import type { useSpineImages } from "../../hooks/useSpineImages";
import { DAY_SPINE_HEIGHT, dayBooks, daySpine, type DaySpine } from "../../shelf/dayBooks";
import { fitDecor } from "../../shelf/decor";
import { spineColorVar } from "../../shelf/spineSize";
import { CaseCell } from "../CaseCell";
import { ColorSpine } from "../ColorSpine";
import { ShelfDecor } from "../ShelfDecor";
import { SpineImage } from "../SpineImage";
import styles from "./WeekShelf.module.css";

/** 날짜 칸 + 그날 기록 (이웃 달 칸은 비어 있다) */
export type DayCell = GridCell & { spines: CalendarSpine[] };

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
              {shown.map((book) => (
                <Book key={`${book.spine.userBookId}-${book.spine.cycleNo}`} book={book} images={images} />
              ))}
            </span>
          </button>
        );
      })}
    </div>
  );
}

/** 책 한 권. 책 이름은 날짜를 눌러 여는 목록이 알려 주므로 그림은 장식이다 */
function Book({ book: { spine, kind, width, loading }, images }: { book: DaySpine & { spine: CalendarSpine }; images: SpineImages }) {
  const { spineUrl, color, title } = spine;
  const reread = spine.cycleNo >= 2;
  return (
    <span className={styles.book}>
      {kind === "image" && spineUrl !== null ? (
        <span
          className={`${styles.photo} ${reread ? styles.reread : ""}`}
          // 불러오는 동안의 자리는 책 색으로 채운다
          style={{ width, height: DAY_SPINE_HEIGHT, backgroundColor: spineColorVar(color) }}
        >
          <SpineImage
            url={spineUrl}
            fit="contain"
            hidden={loading}
            onLoad={(w, h) => images.onLoad(spineUrl, w, h)}
            onError={() => images.onError(spineUrl)}
          />
        </span>
      ) : (
        <ColorSpine title={title} color={color} width={width} height={DAY_SPINE_HEIGHT} reread={reread} />
      )}
      {spine.continuesFromPrevDay && <span className={`${styles.continued} ${spine.continuesToNextDay ? "" : styles.last}`} />}
    </span>
  );
}
