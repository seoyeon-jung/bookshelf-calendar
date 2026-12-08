import { useQuery } from "@tanstack/react-query";
import { ApiError } from "./client";
import { getYearShelf } from "./yearShelf";

/**
 * 연간 책장 쿼리. 빠른 등록·하루 기록이 성공하면 ["me", "year-shelf"] 전체를 무효화한다.
 * 4xx(비로그인 401 등)는 다시 보내도 결과가 같아서 재시도하지 않는다. 그 밖(5xx·네트워크)은 1번만 재시도한다.
 */
export function useYearShelf(year: number, options: { deferInfo?: boolean } = {}) {
  const deferInfo = options.deferInfo ?? false;
  return useQuery({
    queryKey: deferInfo ? ["me", "year-shelf", year, "deferred"] : ["me", "year-shelf", year],
    queryFn: ({ signal }) => getYearShelf(year, signal, deferInfo),
    retry: (failureCount, error) =>
      !(error instanceof ApiError && error.status < 500) && failureCount < 1,
  });
}
