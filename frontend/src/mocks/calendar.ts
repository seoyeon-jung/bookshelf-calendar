/**
 * 월별 캘린더 mock. 실제 도서 정보(YES24)는 쓰지 않고 가상의 제목·저자만 쓴다.
 * 기록은 날짜별로 간단히 적고, buildMockMonth가 기획서 6장 응답 모양(CalendarMonth)으로 바꾼다.
 * 이어 읽기 플래그(continuesFromPrevDay/ToNextDay)는 원래 서버가 계산할 값이라 여기서 계산한다.
 *
 * Node 확인 스크립트(scripts/check-shelf.ts)에서도 import하므로 .ts 확장자까지 적는다.
 */
import type { CalendarDay, CalendarMonth, CalendarSpine, HeightLevel } from "../api/calendar";
import { addDays, daysInMonth, todayKst } from "../shelf/date.ts";
import { spineColorKey } from "../shelf/spineSize.ts";

export type MockBook = {
  userBookId: number;
  cycleNo: number;
  title: string;
  author: string;
  heightLevel: HeightLevel;
  color: string;
};

const book = (
  userBookId: number,
  title: string,
  author: string,
  heightLevel: HeightLevel,
  cycleNo = 1,
): MockBook => ({ userBookId, cycleNo, title, author, heightLevel, color: spineColorKey(userBookId) });

/** 가상의 책 10권 (userBookId → 책) */
export const MOCK_BOOKS: Record<number, MockBook> = Object.fromEntries(
  [
    book(1, "겨울 문장의 온도", "한서윤", 3),
    book(2, "아침 골목 산책 노트", "정다온", 2),
    book(3, "사유의 건축학", "이도겸", 4),
    book(4, "단단한 시스템의 언어", "윤재희", 4, 2),
    book(5, "작은 섬의 지도", "오세린", 1),
    book(6, "회색 도시의 새", "김하람", 2),
    book(7, "느린 우체국의 편지", "윤가을", 1),
    book(8, "바다를 건너는 법", "서도윤", 3),
    book(9, "밤 열한 시의 서가", "문채원", 2),
    book(10, "열두 개의 계단", "백승호", 3),
  ].map((b) => [b.userBookId, b]),
);

/** [userBookId, 그날 읽은 쪽수(없으면 null)] */
type LogEntry = [number, number | null];

/** 날짜별 하루 기록. 2026-11-01은 일요일 */
const MOCK_LOGS: Record<string, LogEntry[]> = {
  // 10월: 몇 건. 10/30~31 → 11/1로 달을 넘어 이어 읽기
  "2026-10-05": [[2, 20]],
  "2026-10-06": [[2, 18]],
  "2026-10-14": [[3, null]],
  "2026-10-30": [[1, 16]],
  "2026-10-31": [[1, 24]],

  // 11월 1주: 겹치는 책 (1번 1~3일, 2번 1~4일 / 3번 5~7일, 4번 6~7일)
  "2026-11-01": [[1, 20], [2, 15]],
  "2026-11-02": [[1, 32], [2, null]],
  "2026-11-03": [[1, 48], [2, 12]],
  "2026-11-04": [[2, 30]],
  "2026-11-05": [[3, null]],
  "2026-11-06": [[3, 25], [4, 40]],
  "2026-11-07": [[3, 18], [4, null]],
  // 11월 2주: 3·4번은 주를 넘어 이어 읽기
  "2026-11-08": [[3, 22], [4, 35], [5, 10]],
  "2026-11-09": [[4, 60], [5, null]],
  "2026-11-10": [[5, 28]],
  "2026-11-12": [[6, 16]],
  "2026-11-13": [[6, null], [1, 24]],
  "2026-11-14": [[1, 30]],
  // 11월 3주: 10권인 날 (쪽수 있는 기록과 없는 기록 섞음)
  "2026-11-17": [
    [1, 12], [2, 8], [3, null], [4, 20], [5, 5],
    [6, null], [7, 30], [8, 15], [9, null], [10, 40],
  ],
  "2026-11-18": [[7, 25], [8, null]],
  "2026-11-19": [[7, 18], [8, 30], [9, 12]],
  "2026-11-20": [[9, 40]],
  // 11월 4주
  "2026-11-22": [[2, 10], [5, 6]],
  "2026-11-23": [[2, 14], [5, null]],
  "2026-11-24": [[2, 22]],
  "2026-11-25": [[10, 80]],
  "2026-11-26": [[10, 100]],
  "2026-11-27": [[10, null]],
  "2026-11-28": [[1, 10]],
  // 11월 5주 ~ 12월: 1·4번은 11/29 → 12/1로 달을 넘어 이어 읽기
  "2026-11-29": [[1, 14], [4, 30]],
  "2026-11-30": [[1, 22], [4, null]],
  "2026-12-01": [[1, 18], [4, 25]],
  "2026-12-02": [[3, 30]],
};

const readOn = (date: string, userBookId: number, today: string) =>
  date <= today && (MOCK_LOGS[date]?.some(([id]) => id === userBookId) ?? false);

/**
 * mock 기록을 그 달의 캘린더 응답으로 바꾼다. 미래 날짜 기록은 넣지 않는다.
 * @param today 테스트용. 기본은 KST 오늘
 */
export function buildMockMonth(month: string, today: string = todayKst()): CalendarMonth {
  const days: CalendarDay[] = [];
  for (let d = 1; d <= daysInMonth(month); d++) {
    const date = `${month}-${String(d).padStart(2, "0")}`;
    const logs = MOCK_LOGS[date];
    if (!logs || date > today) continue;
    const spines: CalendarSpine[] = logs.map(([userBookId, pagesRead]) => {
      const b = MOCK_BOOKS[userBookId];
      return {
        userBookId,
        cycleNo: b.cycleNo,
        title: b.title,
        color: b.color,
        pagesRead,
        heightLevel: b.heightLevel,
        continuesFromPrevDay: readOn(addDays(date, -1), userBookId, today),
        continuesToNextDay: readOn(addDays(date, 1), userBookId, today),
        bookInfoUnavailableReason: null,
        detailUrl: null,
        // #73: 날짜·책마다 겹치지 않는 가짜 기록 id. 쪽수는 1쪽부터 읽은 것으로 둔다 (pagesRead와 맞게)
        logId: Number(date.replaceAll("-", "")) * 100 + userBookId,
        startPage: pagesRead === null ? null : 1,
        endPage: pagesRead,
        memo: null,
        spineUrl: null,
        coverUrl: null,
      };
    });
    days.push({ date, spines });
  }
  return { month, days, finishedBooks: [], attribution: { text: "도서 정보 제공: 예스24", url: "https://www.yes24.com" } };
}

/** 선택한 날 카드의 저자 표시용. API를 연결하면 도서 정보 조회 결과로 바꾼다 */
export function mockAuthorOf(userBookId: number): string | null {
  return MOCK_BOOKS[userBookId]?.author ?? null;
}
