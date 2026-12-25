/**
 * 책가도 책장의 칸 계산 (#141): 한 주를 칸으로 나누기, 칸의 깊이(원근), 달마다 책을 세워 줄에 채우기.
 * 올해 책장 화면과 공유 이미지가 같은 채우기 규칙을 쓴다.
 * (Node 확인 스크립트에서도 import하므로 확장자를 붙인 shelf/* 파일만 import한다)
 */
import { monthDecorPool, type DecorKind } from "./decor.ts";

// ---- 칸의 깊이 ----

export type Depth = { top: number; right: number; bottom: number; left: number };

/**
 * 책장 가운데에서 봤을 때 칸의 천장·벽·바닥이 보이는 두께(px).
 * 왼쪽 칸은 왼쪽 벽이, 위 칸은 천장이 더 보인다.
 * @param x 칸 가운데의 가로 위치 (0 = 책장 왼쪽 끝, 1 = 오른쪽 끝)
 * @param y 칸 가운데의 세로 위치 (0 = 위, 1 = 아래)
 */
export function cellDepth(x: number, y: number): Depth {
  const rx = x * 2 - 1;
  const ry = y * 2 - 1;
  return {
    top: 9 + Math.max(0, -ry) * 9,
    right: 2 + Math.max(0, rx) * 11,
    bottom: 6 + Math.max(0, ry) * 6,
    left: 2 + Math.max(0, -rx) * 11,
  };
}

// ---- 한 주 = 칸 여러 개 ----

/** 빈 날이 이어지면 이 날 수까지 한 칸으로 묶는다 */
const EMPTY_SPAN = 3;

export type WeekCell = { startCol: number; span: number; empty: boolean };

/** 책이 있는 날이 이어지면 한 칸, 빈 날은 세 칸까지 묶는다. 7일을 빠짐없이 덮는다 */
export function weekCells(days: { spines: unknown[] }[]): WeekCell[] {
  const cells: WeekCell[] = [];
  days.forEach((day, col) => {
    const empty = day.spines.length === 0;
    const last = cells.at(-1);
    if (last && last.empty === empty && (!empty || last.span < EMPTY_SPAN)) last.span++;
    else cells.push({ startCol: col, span: 1, empty });
  });
  return cells;
}

export type DecorSpot = { week: number; startCol: number; kind: DecorKind };

/** 한 달 책장에 놓는 최대 개수. 기록이 없는 달에도 어수선하지 않게 */
const DECOR_PER_MONTH = 10;

/** 빈 칸마다 소품 하나: 두 칸 이상 넓으면 캐릭터, 좁으면 문방구. 너무 많으면 고르게 비운다 */
export function decorSpots(weeks: { spines: unknown[] }[][], month: string): DecorSpot[] {
  const pool = monthDecorPool(Number(month.slice(5, 7)));
  const friends = [...pool.friends];
  let nextObject = 0;
  const empty = weeks.flatMap((days, week) =>
    weekCells(days)
      .filter((c) => c.empty)
      .map((c) => ({ week, startCol: c.startCol, span: c.span })),
  );
  const count = Math.min(DECOR_PER_MONTH, empty.length);
  return Array.from({ length: count }, (_, i) => {
    const { week, startCol, span } = empty[Math.floor((i * empty.length) / count)];
    const friend = span >= 2 ? friends.shift() : undefined;
    return { week, startCol, kind: friend ?? pool.objects[nextObject++ % pool.objects.length] };
  });
}

// ---- 달마다 책을 세워 줄에 채우기 (올해 책장, 공유 이미지) ----

export type BookGroup<K, T> = { key: K; items: T[] };

export type BookCell<K, T> = { kind: "books"; key: K; continued: boolean; items: T[]; width: number };
export type CaseCell<K, T> = BookCell<K, T> | { kind: "decor"; width: number };

export type CaseOptions = {
  /** 틀을 포함한 책장 폭 */
  width: number;
  /** 틀(칸 사이 나무)의 두께 */
  gap: number;
  /** 칸 안쪽 좌우 여백의 합 */
  pad: number;
  /** 책 사이 틈 */
  itemGap: number;
  /** 칸의 최소 폭 */
  minCell: number;
  /** 책이 없는 달의 칸 폭 */
  emptyCell: number;
  /** 줄 끝에 이만큼 넘게 남으면 소품 칸을 만들고, 아니면 칸들을 넓힌다 */
  minDecor: number;
};

/** 달을 나눌 때 양쪽에 적어도 이만큼 남긴다 (한 권만 떨어지지 않게) */
const MIN_SPLIT = 2;

/**
 * 묶음(달)을 순서대로 칸에 담아 줄을 만든다. 책은 하나도 빠지지 않는다.
 * 한 달이 줄 끝에 다 안 들어가면 양쪽에 두 권 이상 남게 나누고, 뒤쪽 칸을 continued로 표시한다.
 */
export function packCase<K, T>(groups: BookGroup<K, T>[], widthOf: (item: T) => number, o: CaseOptions): CaseCell<K, T>[][] {
  const cellWidth = (items: T[]) =>
    items.length === 0
      ? o.emptyCell
      : Math.max(o.minCell, o.pad + items.reduce((sum, b) => sum + widthOf(b), 0) + o.itemGap * (items.length - 1));

  const rows: BookCell<K, T>[][] = [];
  let row: BookCell<K, T>[] = [];
  let used = o.gap;
  const push = (key: K, continued: boolean, items: T[]) => {
    const width = cellWidth(items);
    row.push({ kind: "books", key, continued, items, width });
    used += width + o.gap;
  };
  const endRow = () => {
    if (row.length > 0) rows.push(row);
    row = [];
    used = o.gap;
  };

  for (const { key, items } of groups) {
    let rest = items;
    let continued = false;
    for (;;) {
      const room = o.width - used - o.gap;
      if (cellWidth(rest) <= room) {
        push(key, continued, rest);
        break;
      }
      let fit = 0;
      while (fit < rest.length && cellWidth(rest.slice(0, fit + 1)) <= room) fit++;
      const take = Math.min(fit, rest.length - MIN_SPLIT);
      if (take >= MIN_SPLIT) {
        push(key, continued, rest.slice(0, take));
        rest = rest.slice(take);
        continued = true;
      } else if (row.length === 0) {
        // 빈 줄에도 안 들어가는 아주 넓은 책: 넘치더라도 빠뜨리지 않는다
        push(key, continued, rest);
        break;
      }
      endRow();
    }
  }
  endRow();
  return rows.map((cells, r) => fillRow(cells, r, o));
}

/** 줄의 남는 폭: 넓으면 소품 칸(줄마다 자리를 바꿔 가며), 좁으면 칸들이 나눠 갖는다 */
function fillRow<K, T>(cells: BookCell<K, T>[], r: number, o: CaseOptions): CaseCell<K, T>[] {
  const free = o.width - o.gap - cells.reduce((sum, c) => sum + c.width + o.gap, 0);
  if (free <= 0) return cells;
  if (free - o.gap >= o.minDecor) {
    const at = [cells.length, 0, 1][r % 3];
    return [...cells.slice(0, at), { kind: "decor", width: free - o.gap }, ...cells.slice(at)];
  }
  return cells.map((c) => ({ ...c, width: c.width + free / cells.length }));
}
