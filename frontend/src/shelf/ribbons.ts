/**
 * 색 실 계산: 같은 책을 2일 이상 연속으로 읽은 구간을 선반 아래 줄로 그린다.
 * - 응답의 continuesFromPrevDay / continuesToNextDay 플래그만 보고 계산한다 (API로 바꿔도 그대로 동작)
 * - 주가 바뀌는 경계(토→일)와 이웃 달 칸에서는 끊는다
 * - 같은 책도 회독이 다르면 다른 실이다 (재독한 날에는 회독 1·2가 같은 칸에 함께 있다)
 * - 같은 주에서 구간이 겹치면 다음 줄(lane)로 내린다
 * (Node 확인 스크립트에서도 import하므로 다른 파일을 import하지 않는다)
 */

/** 계산에 필요한 책등 필드만 (CalendarSpine과 구조가 같으면 그대로 넘길 수 있다) */
export type RibbonSpine = {
  userBookId: number;
  cycleNo: number;
  color: string;
  continuesFromPrevDay: boolean;
  continuesToNextDay: boolean;
};

export type RibbonCell = {
  inMonth: boolean;
  spines: RibbonSpine[];
};

export type Ribbon = {
  userBookId: number;
  cycleNo: number;
  color: string;
  /** 시작 칸 (0 = 일요일) */
  startCol: number;
  /** 이어진 칸 수 (2 이상) */
  span: number;
  /** 0부터. 겹치면 1, 2 ... */
  lane: number;
};

export type WeekRibbons = {
  ribbons: Ribbon[];
  laneCount: number;
};

const same = (a: RibbonSpine, b: RibbonSpine) => a.userBookId === b.userBookId && a.cycleNo === b.cycleNo;

const has = (cell: RibbonCell | undefined, spine: RibbonSpine) =>
  !!cell && cell.inMonth && cell.spines.some((s) => same(s, spine));

/** 한 주(7칸)의 색 실 구간과 줄 번호 */
export function weekRibbons(cells: RibbonCell[]): WeekRibbons {
  const ribbons: Ribbon[] = [];
  // 줄마다 마지막 구간이 끝난 칸 (다음 구간은 그 칸부터 같은 줄에 놓을 수 있다)
  const laneEnd: number[] = [];

  cells.forEach((cell, col) => {
    if (!cell.inMonth) return;
    for (const spine of cell.spines) {
      // 구간의 시작인지: 주의 첫 칸이거나, 전날과 이어지지 않거나, 전날 칸에 그 책이 없으면 시작
      const continued = col > 0 && spine.continuesFromPrevDay && has(cells[col - 1], spine);
      if (continued) continue;

      let span = 1;
      let current = spine;
      while (col + span < cells.length && current.continuesToNextDay) {
        const next = cells[col + span];
        const nextSpine = next.inMonth
          ? next.spines.find((s) => same(s, spine))
          : undefined;
        if (!nextSpine) break;
        current = nextSpine;
        span++;
      }
      if (span < 2) continue;

      let lane = 0;
      while (laneEnd[lane] !== undefined && laneEnd[lane] > col) lane++;
      laneEnd[lane] = col + span;
      ribbons.push({ userBookId: spine.userBookId, cycleNo: spine.cycleNo, color: spine.color, startCol: col, span, lane });
    }
  });

  return { ribbons, laneCount: laneEnd.length };
}
