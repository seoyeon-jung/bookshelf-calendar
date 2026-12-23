/**
 * 연도 선택 (#119). 보고 있는 해는 주소의 ?year=에 두어 새로고침·뒤로 가기에도 유지된다.
 * 오늘은 "yyyy-MM-dd"(KST, todayKst())로 받는다. (Node 확인 스크립트에서도 import한다)
 */

/** 서버가 받는 가장 이른 해 (MyYearShelfController.MIN_YEAR) */
export const MIN_YEAR = 2000;

export function yearOf(today: string): number {
  return Number(today.slice(0, 4));
}

export function isPastYear(year: number, today: string): boolean {
  return year < yearOf(today);
}

/** 주소의 year. 없거나 형식이 틀리거나 범위(2000~올해)를 벗어나면 올해 */
export function parseYearParam(param: string | null, today: string): number {
  const thisYear = yearOf(today);
  if (param === null || !/^\d{4}$/.test(param)) return thisYear;
  const year = Number(param);
  return year >= MIN_YEAR && year <= thisYear ? year : thisYear;
}

/** 그 해 책장 주소. 올해는 하단 탭과 같은 /year */
export function yearPath(year: number, today: string): string {
  return isPastYear(year, today) ? `/year?year=${year}` : "/year";
}

/** 그 해에 꽂는 빠른 등록 주소. 화면을 연 채 해가 바뀌어도 보던 해에 꽂히도록 올해도 연도를 적는다 */
export function yearAddPath(year: number): string {
  return `/year/add?year=${year}`;
}
