import type { ReadingBook, YearShelf } from "../../api/yearShelf";
import { useElementWidth } from "../../hooks/useElementWidth";
import { useSpineImages } from "../../hooks/useSpineImages";
import { cellDepth, packCase, type BookCell, type CaseCell as Cell } from "../../shelf/bookCase";
import { fitDecor, YEAR_DECOR, zodiacOf, type DecorKind } from "../../shelf/decor";
import type { YearShelfKey } from "../../shelf/sheet";
import { spineColorVar } from "../../shelf/spineSize";
import { yearSpine, type YearSpine } from "../../shelf/yearShelf";
import { CaseCell } from "../CaseCell";
import { ColorSpine } from "../ColorSpine";
import { ShelfDecor } from "../ShelfDecor";
import { SpineImage } from "../SpineImage";
import styles from "./YearCase.module.css";

type Item = { book: ReadingBook; reading: boolean; spine: YearSpine };

/** 너비를 재기 전 책장 너비(px): 390px 화면 기준 */
const DEFAULT_WIDTH = 366;
/** 틀 두께, 칸 높이(px). CSS와 같다 */
const FRAME = 6;
const CELL_HEIGHT = 182;
/** 이 폭보다 넓은 소품 칸은 둘로 나눈다 */
const WIDE_DECOR = 150;
/** "8월 이어서"가 들어가는 칸 폭 */
const CONTINUED_LABEL = 68;

type YearCaseProps = {
  data: Pick<YearShelf, "months" | "someday" | "reading">;
  selected: YearShelfKey | null;
  onOpen: (key: YearShelfKey) => void;
};

/**
 * 올해 책장 (#107, #141): 한 달이 한 칸이고 책을 실제 책등 이미지로 세워 꽂는다. 책이 많은 달은 칸이 넓어지고 줄이 늘어난다.
 * 책이 없는 달은 그 달의 띠 동물이 지키고, 줄의 남는 자리에는 문방구를 둔다. 지금 읽는 책은 12월에 책갈피를 꽂아 둔다.
 * 칸 전체가 버튼이고, 누르면 제목과 예스24 링크가 있는 목록 시트가 열린다.
 */
export function YearCase({ data, selected, onOpen }: YearCaseProps) {
  const [ref, measured] = useElementWidth<HTMLDivElement>();
  const images = useSpineImages();
  const width = measured || DEFAULT_WIDTH;

  const itemOf = (book: ReadingBook, reading = false): Item => ({ book, reading, spine: yearSpine(book, images.stateOf(book.spineUrl)) });
  const groups: { key: YearShelfKey; items: Item[] }[] = data.months.map(({ month, books }) => ({
    key: month,
    items: [...books.map((b) => itemOf(b)), ...(month === 12 ? data.reading.map((b) => itemOf(b, true)) : [])],
  }));
  if (data.someday.length > 0) groups.push({ key: "someday", items: data.someday.map((b) => itemOf(b)) });

  const rows = packCase(groups, (item) => item.spine.width, {
    width,
    gap: FRAME,
    pad: 20,
    itemGap: 1,
    minCell: 46,
    emptyCell: 64,
    minDecor: 54,
  });
  // 소품은 놓는 순서대로 하나씩 꺼내 쓴다 (같은 책장이면 다시 열어도 같은 자리)
  const decorBefore = rows.map((_, r) => rows.slice(0, r).flat().filter((c) => c.kind === "decor").length * 4);

  return (
    <div ref={ref} className={styles.case}>
      {rows.map((row, r) => {
        const y = (r + 0.5) / rows.length;
        const lefts = row.map((_, i) => FRAME + row.slice(0, i).reduce((sum, c) => sum + c.width + FRAME, 0));
        const depthOf = (i: number) => cellDepth((lefts[i] + row[i].width / 2) / width, y);
        return (
          <div key={r} className={styles.row}>
            {row.map((cell, i) =>
              cell.kind === "decor" ? (
                <DecorCells key="decor" cell={cell} depth={depthOf(i)} from={decorBefore[r]} />
              ) : (
                <MonthCell
                  key={`${cell.key}-${cell.continued}`}
                  cell={cell}
                  depth={depthOf(i)}
                  selected={selected === cell.key}
                  onOpen={() => onOpen(cell.key)}
                  images={images}
                />
              ),
            )}
          </div>
        );
      })}
    </div>
  );
}

type MonthCellProps = {
  cell: BookCell<YearShelfKey, Item>;
  depth: ReturnType<typeof cellDepth>;
  selected: boolean;
  onOpen: () => void;
  images: ReturnType<typeof useSpineImages>;
};

function MonthCell({ cell, depth, selected, onOpen, images }: MonthCellProps) {
  const name = cell.key === "someday" ? "언젠가" : `${cell.key}월`;
  const finished = cell.items.filter((b) => !b.reading).length;
  const reading = cell.items.length - finished;
  const count = [finished > 0 && `완독 ${finished}권`, reading > 0 && `지금 읽는 책 ${reading}권`].filter(Boolean).join(", ");
  const empty = cell.items.length === 0;

  return (
    <button
      type="button"
      className={styles.month}
      style={{ width: cell.width }}
      aria-label={`${cell.key === "someday" ? "달을 모르는 완독" : name}${cell.continued ? " 이어서" : ""}, ${count || "책 없음"}`}
      aria-haspopup={empty ? undefined : "dialog"}
      disabled={empty}
      onClick={onOpen}
    >
      <CaseCell depth={depth} className={`${styles.cell} ${selected ? styles.selected : ""}`}>
        <span className={styles.books}>
          {empty && cell.key !== "someday" && (
            <ShelfDecor kind={zodiacOf(cell.key)} height={fitDecor(zodiacOf(cell.key), cell.width - 8, 80).height} />
          )}
          {cell.items.map((item) => (
            <Book key={`${item.book.userBookId}-${item.reading}`} item={item} images={images} />
          ))}
        </span>
      </CaseCell>
      <span className={styles.label}>{cell.continued && cell.width >= CONTINUED_LABEL ? `${name} 이어서` : name}</span>
    </button>
  );
}

/** 책 한 권. 제목은 버튼을 눌러 여는 목록이 알려 주므로 그림은 장식이다 */
function Book({ item, images }: { item: Item; images: ReturnType<typeof useSpineImages> }) {
  const { book, reading, spine } = item;
  const reread = book.cycleNo >= 2;
  return (
    <span className={styles.book}>
      {spine.kind === "image" && book.spineUrl !== null ? (
        <span
          className={`${styles.photo} ${reread ? styles.reread : ""}`}
          // 불러오는 동안의 자리는 책 색으로 채운다
          style={{ width: spine.width, height: spine.height, backgroundColor: spineColorVar(book.color) }}
        >
          <SpineImage
            url={book.spineUrl}
            fit="contain"
            hidden={spine.loading}
            onLoad={(w, h) => images.onLoad(book.spineUrl!, w, h)}
            onError={() => images.onError(book.spineUrl!)}
          />
        </span>
      ) : (
        <ColorSpine title={book.title} color={book.color} width={spine.width} height={spine.height} reread={reread} />
      )}
      {reading && <span className={styles.ribbon} />}
    </span>
  );
}

/** 줄의 남는 자리: 위아래 두 칸에 문방구를 하나씩. 넓으면 두 줄로 나눈다 */
function DecorCells({ cell, depth, from }: { cell: Cell<YearShelfKey, Item>; depth: ReturnType<typeof cellDepth>; from: number }) {
  const columns = cell.width > WIDE_DECOR ? 2 : 1;
  const width = (cell.width - (columns - 1) * FRAME) / columns;
  const kindAt = (n: number): DecorKind => YEAR_DECOR[(from + n) % YEAR_DECOR.length];
  return (
    <span className={styles.decor} style={{ width: cell.width }} aria-hidden="true">
      {Array.from({ length: columns }, (_, c) => {
        const top = Math.round((CELL_HEIGHT - FRAME) * (c % 2 === 0 ? 0.55 : 0.42));
        return (
          <span key={c} className={styles.decorColumn} style={{ width }}>
            {[top, CELL_HEIGHT - FRAME - top].map((height, i) => {
              const kind = kindAt(c * 2 + i);
              return (
                <CaseCell key={i} depth={depth} style={{ height }}>
                  <span className={styles.books}>
                    <ShelfDecor kind={kind} height={fitDecor(kind, width - 14, height - 24).height} />
                  </span>
                </CaseCell>
              );
            })}
          </span>
        );
      })}
    </span>
  );
}
