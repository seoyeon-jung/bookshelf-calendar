/**
 * 월간 책장의 눕힌 책 배치 (#106): 이어서 읽은 날만큼 긴 책 한 권으로, 한 주에 3층까지 쌓는다.
 * - 응답의 continuesFromPrevDay / continuesToNextDay 플래그만 보고 계산한다
 * - 주가 바뀌는 경계(토→일)와 이웃 달 칸에서는 끊는다
 * - 같은 책도 회독이 다르면 다른 책으로 놓는다 (재독한 날에는 회독 1·2가 같은 칸에 함께 있다)
 * - 자리가 모자라면 그 주에 오래 읽은 책을 먼저 놓는다 (길수록 제목이 잘 보인다). 못 놓은 책은 날짜 칸에 "+N"
 * (Node 확인 스크립트에서도 import하므로 다른 파일을 import하지 않는다)
 */

/** 한 주에 쌓는 최대 층 수 */
export const MAX_LAYERS = 3;

/** 계산에 필요한 필드만 (CalendarSpine과 구조가 같으면 그대로 넘길 수 있다) */
type ShelfSpine = {
  userBookId: number;
  cycleNo: number;
  continuesFromPrevDay: boolean;
  continuesToNextDay: boolean;
};

export type ShelfCell<S extends ShelfSpine = ShelfSpine> = {
  inMonth: boolean;
  spines: S[];
};

export type LyingBook<S extends ShelfSpine = ShelfSpine> = {
  /** 구간 첫날의 기록 (제목·색을 여기서 읽는다) */
  spine: S;
  /** 시작 칸 (0 = 일요일) */
  startCol: number;
  /** 이어진 칸 수 (1 이상) */
  span: number;
  /** 0 = 선반 바로 위 */
  layer: number;
};

export type WeekBooks<S extends ShelfSpine = ShelfSpine> = {
  books: LyingBook<S>[];
  /** 날짜 칸마다 자리가 없어 그리지 못한 권수 ("+N") */
  hidden: number[];
};

const same = (a: ShelfSpine, b: ShelfSpine) => a.userBookId === b.userBookId && a.cycleNo === b.cycleNo;

/** 한 주(7칸)에 놓을 책과 칸마다 숨은 권수 */
export function weekBooks<S extends ShelfSpine>(cells: ShelfCell<S>[]): WeekBooks<S> {
  const find = (col: number, spine: S) =>
    cells[col]?.inMonth ? cells[col].spines.find((s) => same(s, spine)) : undefined;

  const runs: Omit<LyingBook<S>, "layer">[] = [];
  cells.forEach((cell, startCol) => {
    if (!cell.inMonth) return;
    for (const spine of cell.spines) {
      // 전날 칸에서 이어지는 책은 이미 그 구간에 들어 있다
      if (spine.continuesFromPrevDay && find(startCol - 1, spine)) continue;
      let span = 1;
      let last = spine;
      while (last.continuesToNextDay) {
        const next = find(startCol + span, spine);
        if (!next) break;
        last = next;
        span++;
      }
      runs.push({ spine, startCol, span });
    }
  });
  // 긴 책 먼저, 같으면 먼저 시작한 책 (sort는 안정 정렬이라 나머지는 응답 순서)
  runs.sort((a, b) => b.span - a.span || a.startCol - b.startCol);

  const books: LyingBook<S>[] = [];
  const hidden = cells.map(() => 0);
  for (const run of runs) {
    const end = run.startCol + run.span;
    const taken = books.filter((b) => b.startCol < end && run.startCol < b.startCol + b.span).map((b) => b.layer);
    let layer = 0;
    while (taken.includes(layer)) layer++;
    if (layer < MAX_LAYERS) books.push({ ...run, layer });
    else for (let col = run.startCol; col < end; col++) hidden[col]++;
  }
  return { books, hidden };
}

// ---- 소품 ----

const DECOR_KINDS = ["cat", "plant", "mug", "lamp"] as const;
const DECOR_PER_MONTH = 2;
const DECOR_MIN_SPAN = 2;

export type DecorSpot = {
  /** 몇째 주 (0부터) */
  week: number;
  /** 빈 자리의 시작 칸과 길이. 소품은 그 가운데에 놓는다 */
  startCol: number;
  span: number;
  kind: (typeof DECOR_KINDS)[number];
};

/** 소품 자리: 책 없는 칸이 두 칸 이상 이어진 주 가운데 넓은 곳부터 한 달에 두 개. 종류는 달로 정해 다시 열어도 같다 */
export function decorSpots(weeks: ShelfCell[][], month: string): DecorSpot[] {
  const widest = weeks.map((cells, week) => {
    let best = { week, startCol: 0, span: 0 };
    let start = 0;
    cells.forEach((cell, col) => {
      if (cell.spines.length > 0) start = col + 1;
      else if (col + 1 - start > best.span) best = { week, startCol: start, span: col + 1 - start };
    });
    return best;
  });
  const first = Number(month.slice(5, 7));
  return widest
    .filter((spot) => spot.span >= DECOR_MIN_SPAN)
    .sort((a, b) => b.span - a.span || a.week - b.week)
    .slice(0, DECOR_PER_MONTH)
    .sort((a, b) => a.week - b.week)
    .map((spot, i) => ({ ...spot, kind: DECOR_KINDS[(first + i) % DECOR_KINDS.length] }));
}
