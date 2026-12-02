import { useQuery } from "@tanstack/react-query";
import { buildMockMonth } from "../mocks/calendar";
import type { CalendarMonth } from "./calendar";

/**
 * 월별 캘린더 쿼리. 지금은 mock을 돌려준다.
 * 실제 월별 캘린더 API(기획서 6장)를 연결할 때는 queryFn만 바꾸면 된다.
 */
export function useCalendarMonth(month: string) {
  return useQuery({
    queryKey: ["me", "calendar", month],
    queryFn: (): Promise<CalendarMonth> => Promise.resolve(buildMockMonth(month)),
  });
}
