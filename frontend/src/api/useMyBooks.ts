import { useQuery } from "@tanstack/react-query";
import { ApiError } from "./client";
import { getMyBooks, type UserBookStatus } from "./myBooks";

/**
 * 내 서재 목록 쿼리. 상태가 바뀌면 queryKey가 바뀌어 새로 조회하고, 이전 요청은 abort된다.
 * 4xx(비로그인 401 등)는 다시 보내도 결과가 같아서 재시도하지 않는다. 그 밖(5xx·네트워크)은 1번만 재시도한다.
 */
export function useMyBooks(status?: UserBookStatus) {
  return useQuery({
    queryKey: ["me", "books", status ?? "ALL"],
    queryFn: ({ signal }) => getMyBooks(status, signal),
    retry: (failureCount, error) =>
      !(error instanceof ApiError && error.status < 500) && failureCount < 1,
  });
}
