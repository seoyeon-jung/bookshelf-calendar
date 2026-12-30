import { DAY_NAMES, dayOfWeek, formatMonthDay } from "./date.ts";

/** 연간 책장에서 고른 선반: 1~12월 또는 달 모름 선반 */
export type YearShelfKey = number | "someday";

/** 월별 책장 위쪽 한 줄 "펼쳐둔 책 N/10권"과 스크린리더 이름 (누르면 목록 시트가 열린다) */
export function readingNowLine(count: number, limit: number): { text: string; label: string } {
  return {
    text: `펼쳐둔 책 ${count}/${limit}권`,
    label: `펼쳐둔 책 ${limit}권 중 ${count}권, 목록 열기`,
  };
}

/** 날짜 시트 제목: "12월 5일 (토)" */
export function dayTitle(date: string): string {
  return `${formatMonthDay(date)} (${DAY_NAMES[dayOfWeek(date)]})`;
}

/** 월간 책장의 '이달에 완독한 책' 시트 제목 (#157): "3월에 완독한 책" */
export function finishedSheetTitle(month: string): string {
  return `${Number(month.slice(5))}월에 완독한 책`;
}

/** 연간 책장 선반 시트 제목: 달은 "3월", 달 모름 선반은 "2026 완독" */
export function yearSheetTitle(key: YearShelfKey, year: number): string {
  return key === "someday" ? `${year} 완독` : `${key}월`;
}

/**
 * 배경 탭 판정: 누른 곳(pointerdown)과 뗀 곳(click)이 모두 배경 레이어일 때만 true.
 * 시트 안에서 글자를 끌다가 배경에서 손을 떼도 닫히지 않게 한다.
 */
export function isBackdropTap(downTarget: unknown, upTarget: unknown, layer: unknown): boolean {
  return downTarget !== null && downTarget === layer && upTarget === layer;
}

/**
 * 화면 키패드가 창을 가린 높이(px) (#109). 휴대폰 브라우저는 키패드가 올라와도 화면 아래에 붙인 창을 옮겨 주지 않아 직접 잰다.
 * 확대해서 보는 중이면 보이는 높이가 줄어도 키패드가 아니고, 아주 작은 차이는 주소창이 접히는 것이라 0으로 본다
 */
export function keyboardInset(fullHeight: number, view: { height: number; offsetTop: number; scale: number }): number {
  if (view.scale > 1.01) return 0;
  const covered = Math.round(fullHeight - view.height - view.offsetTop);
  return covered > 80 ? covered : 0;
}
