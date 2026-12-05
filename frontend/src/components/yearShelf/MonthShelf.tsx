import type { ReadingBook, ShelfBook } from "../../api/yearShelf";
import { useElementWidth } from "../../hooks/useElementWidth";
import { useSpineImages } from "../../hooks/useSpineImages";
import { imageStatus } from "../../shelf/spineImage";
import { spineColorVar } from "../../shelf/spineSize";
import {
  DEFAULT_SHELF_WIDTH,
  fitVariableSpines,
  lyingStackWidth,
  lyingThickness,
  shelfCountLabel,
  yearImageWidth,
  yearSpineHeight,
  yearSpineWidth,
  type PropKind,
} from "../../shelf/yearShelf";
import { SpineImage } from "../SpineImage";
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
  /** 이 선반의 책 목록 시트가 열려 있다 */
  selected: boolean;
  onOpen: () => void;
};

/**
 * 연간 책장 선반 한 칸 (#58 나무 틀 시안: 밝은 뒤판 + 나무 받침, 왼쪽 위 달 이름, 오른쪽 위 완독 권수).
 * 선반 전체가 버튼이다 (책등은 4~14px라 책등마다 터치 영역 44px을 줄 수 없다).
 * 누르면 그 선반의 책 목록이 바텀 시트로 열린다 (#61).
 * 책등은 실제 판형 비율 (#79): 높이 = 세로 mm × 0.25px, 폭 = 책등 이미지 비율(불러오기 전·대체는 두께 mm × 0.25px).
 * 폭이 책마다 달라서 선반 실제 너비(ResizeObserver, 못 재면 390px 기준값)에 맞춰 같은 비율로 줄이고(fitVariableSpines),
 * 이미지를 불러와 폭이 바뀌면 다시 계산한다. "이미지 준비중"·실패·CUSTOM은 지금 색 책등(띠 포함).
 */
export function MonthShelf({ label, name, books, reading = [], prop, selected, onOpen }: MonthShelfProps) {
  const [spinesRef, measured] = useElementWidth<HTMLSpanElement>();
  const shelfWidth = measured || DEFAULT_SHELF_WIDTH;
  // 책등 이미지 URL별 불러오기 결과 (화면 메모리에만, 저장 없음)
  const images = useSpineImages();
  const spines = books.map((b) => {
    const height = yearSpineHeight(b.lengthMm);
    const state = images.stateOf(b.spineUrl);
    const status = b.spineUrl === null ? "fallback" : imageStatus(state);
    const width =
      status === "ok" && state?.kind === "loaded"
        ? yearImageWidth(state.naturalWidth, state.naturalHeight, height)
        : yearSpineWidth(b.thicknessMm, height);
    return { book: b, height, width, status };
  });
  // 눕힌 책 길이 = 세웠을 때 높이 (같은 실제 비율)
  const lengths = reading.map((b) => yearSpineHeight(b.lengthMm));
  const fit = fitVariableSpines(
    spines.map((s) => s.width),
    Math.max(0, shelfWidth - lyingStackWidth(lengths)),
  );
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
      aria-haspopup={empty ? undefined : "dialog"}
      disabled={empty}
      onClick={onOpen}
    >
      <span className={styles.body} aria-hidden="true">
        <span className={styles.label}>{label}</span>
        <span ref={spinesRef} className={styles.spines}>
          {spines.slice(0, fit.visible).map(({ book: b, height, status }, i) => (
            <span
              key={`${b.userBookId}-${b.cycleNo}`}
              className={[
                styles.spine,
                status === "ok" ? styles.image : "",
                b.cycleNo >= 2 ? styles.reread : "",
              ].join(" ")}
              style={{
                width: fit.widths[i],
                height,
                backgroundColor: spineColorVar(b.color),
              }}
            >
              {b.spineUrl !== null && status !== "fallback" && (
                <SpineImage
                  url={b.spineUrl}
                  fit="contain"
                  hidden={status === "loading"}
                  onLoad={(w, h) => b.spineUrl && images.onLoad(b.spineUrl, w, h)}
                  onError={() => b.spineUrl && images.onError(b.spineUrl)}
                />
              )}
            </span>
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
