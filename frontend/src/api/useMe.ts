import { queryOptions } from "@tanstack/react-query";
import { ApiError } from "./client";
import { getMe } from "./me";

/**
 * 로그인 사용자 정보 쿼리 옵션 (#66). 공유 이미지를 만들 때 queryClient.ensureQueryData로 쓴다
 * (캐시에 있으면 그 값, 없으면 받아올 때까지 기다린다).
 * 4xx(비로그인 401 등)는 다시 보내도 결과가 같아서 재시도하지 않는다. 그 밖(5xx·네트워크)은 1번만 재시도한다.
 */
export const meQueryOptions = queryOptions({
  queryKey: ["me", "profile"],
  queryFn: ({ signal }) => getMe(signal),
  retry: (failureCount, error) => !(error instanceof ApiError && error.status < 500) && failureCount < 1,
});
