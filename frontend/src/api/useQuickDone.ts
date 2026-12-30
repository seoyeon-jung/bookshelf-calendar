import { useMutation, useQueryClient } from "@tanstack/react-query";
import { quickDone } from "./myBooks";

/**
 * 빠른 등록 mutation. 성공하면 내 서재 목록 캐시(["me", "books", ...] 전체)와 연간 책장(["me", "year-shelf", ...]),
 * 월간 책장(["me", "calendar", ...], 하루 기록 없이 완독한 책도 꽂힌다 #157) 캐시를 무효화해 세 화면이 새로고침 없이 새로 조회하게 한다.
 * retry 없음: 409·400은 다시 보내도 같고, 네트워크 오류 재시도는 사용자가 버튼으로 한다 (중복 등록 방지).
 */
export function useQuickDone() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: quickDone,
    retry: false,
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: ["me", "books"] }),
        queryClient.invalidateQueries({ queryKey: ["me", "year-shelf"] }),
        queryClient.invalidateQueries({ queryKey: ["me", "calendar"] }),
      ]),
  });
}
