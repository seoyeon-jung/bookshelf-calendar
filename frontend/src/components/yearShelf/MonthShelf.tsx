import type { ReadingBook, ShelfBook } from "../../api/yearShelf";
import { useElementWidth } from "../../hooks/useElementWidth";
import { spineColorVar, spineHeight } from "../../shelf/spineSize";
import {
  DEFAULT_SHELF_WIDTH,
  fitSpines,
  lyingStackWidth,
  lyingThickness,
  shelfCountLabel,
  type PropKind,
} from "../../shelf/yearShelf";
import { ShelfProp } from "./ShelfProp";
import styles from "./MonthShelf.module.css";

type MonthShelfProps = {
  /** 화면에 보이는 선반 이름 ("3월"). null이면 이름을 표시하지 않는다 (달 모름 선반) */
  label: string | null;
  /** 스크린리더용 선반 이름 */
  name: string;
  books: ShelfBook[];
  /** 끝에 눕혀 놓는 지금 읽는 책 (12월 선반만) */
  reading?: ReadingBook[];
  /** 책이 없을 때 놓을 소품. null이면 비워 둔다 */
  prop: PropKind | null;
  selected: boolean;
  /** 카드 영역 id (aria-controls) */
  cardId: string;
  onToggle: () => void;
};

/**
 * 연간 책장 선반 한 칸 (#58 나무 틀 시안: 밝은 뒤판 + 나무 받침, 왼쪽 위 달 이름, 오른쪽 위 완독 권수).
 * 선반 전체가 버튼이다 (책등은 4~14px라 책등마다 터치 영역 44px을 줄 수 없다).
 * 누르면 선반 바로 아래에 그 선반의 책 목록 카드가 열린다.
 * 책등 두께는 선반 실제 너비(ResizeObserver, 못 재면 390px 기준값)에 맞춘다.
 */
export function MonthShelf({ label, name, books, reading = [], prop, selected, cardId, onToggle }: MonthShelfProps) {
  const [spinesRef, measured] = useElementWidth<HTMLSpanElement>();
  const shelfWidth = measured || DEFAULT_SHELF_WIDTH;
  const lengths = reading.map((b) => spineHeight(b.heightLevel));
  const fit = fitSpines(books.length, Math.max(0, shelfWidth - lyingStackWidth(lengths)));
  const thickness = lyingThickness(reading.length);
  const empty = books.length === 0 && reading.length === 0;

  const countText = [
    books.length > 0 ? `완독 ${books.length}권` : null,
    reading.length > 0 ? `지금 읽는 책 ${reading.length}권` : null,
  ]
    .filter(Boolean)
    .join(", ");

  return (
    <button
      type="button"
      className={`${styles.shelf} ${selected ? styles.selected : ""}`}
      aria-label={`${name}${countText ? `, ${countText}` : ", 책 없음"}`}
      aria-expanded={empty ? undefined : selected}
      aria-controls={empty ? undefined : cardId}
      disabled={empty}
      onClick={onToggle}
    >
      <span className={styles.body} aria-hidden="true">
        <span className={styles.label}>{label}</span>
        <span ref={spinesRef} className={styles.spines}>
          {books.slice(0, fit.visible).map((b) => (
            <span
              key={`${b.userBookId}-${b.cycleNo}`}
              className={`${styles.spine} ${b.cycleNo >= 2 ? styles.reread : ""}`}
              style={{
                width: fit.width,
                height: spineHeight(b.heightLevel),
                backgroundColor: spineColorVar(b.color),
              }}
            />
          ))}
          {fit.hidden > 0 && <span className={styles.more}>+{fit.hidden}</span>}
          {empty && prop && <ShelfProp kind={prop} />}
          {reading.length > 0 && (
            <span className={styles.lying} style={{ width: Math.max(...lengths) }}>
              {reading.map((b, i) => (
                <span
                  key={`${b.userBookId}-${b.cycleNo}`}
                  className={styles.lyingBook}
                  style={{
                    width: lengths[i],
                    height: thickness,
                    backgroundColor: spineColorVar(b.color),
                  }}
                />
              ))}
            </span>
          )}
        </span>
        <span className={styles.count}>{shelfCountLabel(books.length)}</span>
      </span>
      <span className={styles.board} aria-hidden="true" />
    </button>
  );
}
