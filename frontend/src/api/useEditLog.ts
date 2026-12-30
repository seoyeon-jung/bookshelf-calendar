import { useMutation, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { deleteLog, updateLog, type UpdateLogRequest } from "./logs";

/**
 * 기록을 고치거나 지운 뒤 다시 불러올 화면 (#73).
 * 캘린더 전체(책등 두께·이어 읽은 날 표시가 달 경계를 넘는다), 연간 책장, 서재 목록(현재 쪽·회독 정보)
 */
function invalidateAfterLogEdit(queryClient: QueryClient) {
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: ["me", "calendar"] }),
    queryClient.invalidateQueries({ queryKey: ["me", "year-shelf"] }),
    queryClient.invalidateQueries({ queryKey: ["me", "books"] }),
  ]);
}

/** 기록 쪽수·메모 고치기. retry 없음: 400·404는 다시 보내도 같다 */
export function useUpdateLog() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ logId, body }: { logId: number; body: UpdateLogRequest }) => updateLog(logId, body),
    retry: false,
    onSuccess: () => invalidateAfterLogEdit(queryClient),
  });
}

/** 기록 지우기. retry 없음: 지운 뒤 다시 보내면 404다 */
export function useDeleteLog() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (logId: number) => deleteLog(logId),
    retry: false,
    onSuccess: () => invalidateAfterLogEdit(queryClient),
  });
}
