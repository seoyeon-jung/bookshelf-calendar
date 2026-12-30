import { useMutation, useQueryClient, type QueryClient } from "@tanstack/react-query";
import type { FinishedValue } from "../shelf/finishedEdit";
import { addFinishedLog, deleteLog, updateLog, type UpdateLogRequest } from "./logs";
import { changeFinished } from "./myBooks";

/**
 * 기록을 고치거나 지운 뒤 다시 불러올 화면 (#73).
 * 캘린더 전체(읽은 쪽수·이어 읽은 날 표시가 달 경계를 넘는다), 연간 책장, 서재 목록(현재 쪽·회독 정보)
 */
function invalidateAfterLogEdit(queryClient: QueryClient) {
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: ["me", "calendar"] }),
    queryClient.invalidateQueries({ queryKey: ["me", "year-shelf"] }),
    queryClient.invalidateQueries({ queryKey: ["me", "books"] }),
  ]);
}

/**
 * 기록 쪽수·메모·날짜 고치기. retry 없음: 400·404는 다시 보내도 같다.
 * onMoved는 날짜를 옮겼을 때 다시 불러오기보다 먼저 부른다: 다시 불러오면 그 기록이 원래 날짜에서 빠져 고치기 화면이 사라지고,
 * mutate에 넘긴 onSuccess는 불리지 않는다 (useChangeBookStatus와 같은 이유)
 */
export function useUpdateLog(onMoved?: (date: string) => void) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ logId, body }: { logId: number; body: UpdateLogRequest }) => updateLog(logId, body),
    retry: false,
    onSuccess: (res, { body }) => {
      if (body.readDate !== undefined) onMoved?.(res.readDate);
      return invalidateAfterLogEdit(queryClient);
    },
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

/** 완독한 날 고치기 (#159). onSaved를 다시 불러오기보다 먼저 부르는 이유는 useUpdateLog와 같다 */
export function useChangeFinished(onSaved: (value: FinishedValue) => void) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ userBookId, cycleNo, value }: { userBookId: number; cycleNo: number; value: FinishedValue }) =>
      changeFinished(userBookId, { cycleNo, ...value }),
    retry: false,
    onSuccess: (_, { value }) => {
      onSaved(value);
      return invalidateAfterLogEdit(queryClient);
    },
  });
}

/** 완독한 책에 읽은 날 추가 (#159) */
export function useAddFinishedLog(onSaved: (date: string) => void) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ userBookId, cycleNo, readDate }: { userBookId: number; cycleNo: number; readDate: string }) =>
      addFinishedLog(userBookId, { cycleNo, readDate }),
    retry: false,
    onSuccess: (res) => {
      onSaved(res.readDate);
      return invalidateAfterLogEdit(queryClient);
    },
  });
}
