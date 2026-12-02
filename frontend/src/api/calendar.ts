/**
 * 월별 캘린더 응답 (기획서 6장 캘린더 응답 예시).
 * 지금은 src/mocks/calendar.ts가 이 모양으로 만들어 주고, API를 연결하면 서버 응답으로 바뀐다.
 */

/** 책 분량 단계. 1이 가장 얇은 책, 4가 가장 두꺼운 책 (책등 높이) */
export type HeightLevel = 1 | 2 | 3 | 4;

/** 그날 꽂힌 책등 하나 = 하루 기록 하나 */
export type CalendarSpine = {
  userBookId: number;
  cycleNo: number;
  title: string;
  /** 책등 색 토큰 키. 예: "spine-3" → var(--spine-3) */
  color: string;
  /** 그날 읽은 쪽수. 입력하지 않았으면 null */
  pagesRead: number | null;
  heightLevel: HeightLevel;
  /** 전날에도 같은 책을 읽었는지 (달이 바뀌어도 이어서 계산) */
  continuesFromPrevDay: boolean;
  /** 다음 날에도 같은 책을 읽었는지 */
  continuesToNextDay: boolean;
};

export type CalendarDay = {
  /** yyyy-MM-dd */
  date: string;
  spines: CalendarSpine[];
};

export type CalendarMonth = {
  /** yyyy-MM */
  month: string;
  /** 기록이 있는 날만 들어 있다 */
  days: CalendarDay[];
};
