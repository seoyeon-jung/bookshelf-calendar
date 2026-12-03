import { useQuery } from "@tanstack/react-query";
import type { CalendarMonth } from "./calendar";
import { api } from "./client";

/** 월별 캘린더 쿼리. 달마다 캐시 키가 달라서 이전 달로 돌아오면 캐시를 쓴다 */
export function useCalendarMonth(month: string) {
  return useQuery({
    queryKey: ["me", "calendar", month],
    queryFn: () => api<CalendarMonth>(`/api/me/calendar?month=${encodeURIComponent(month)}`),
  });
}
