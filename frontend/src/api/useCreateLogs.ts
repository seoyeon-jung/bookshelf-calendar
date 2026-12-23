import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { LogResult } from "../shelf/logForm";
import { createLog, type CreateLogRequest } from "./logs";

/**
 * 여러 권의 하루 기록 mutation. API가 1권 단위라 권마다 POST를 차례로 보낸다.
 * 서버가 사용자 행을 잠가 어차피 한 줄로 처리하므로 병렬로 보내도 빨라지지 않고, 차례로 보내면 책별 결과를 다루기 쉽다.
 * 한 권이 실패해도 멈추지 않고 책별 결과를 돌려준다 (이미 저장된 기록은 되돌리지 않는다).
 * 성공이 1건 이상이면 캘린더 전체(이어 읽은 날 표시가 달 경계를 넘는다)와 서재 목록(회독 시작일·현재 쪽이 바뀐다),
 * 연간 책장(12월 선반 끝의 지금 읽는 책)을 무효화한다.
 * retry 없음: 409·400은 다시 보내도 같고, 다시 보내기는 사용자가 실패한 책만 고른다 (중복 기록 방지).
 */
export function useCreateLogs() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (requests: CreateLogRequest[]): Promise<LogResult[]> => {
      const results: LogResult[] = [];
      for (const request of requests) {
        try {
          await createLog(request);
          results.push({ userBookId: request.userBookId, ok: true });
        } catch (error) {
          results.push({ userBookId: request.userBookId, ok: false, error });
        }
      }
      return results;
    },
    retry: false,
    onSuccess: async (results) => {
      if (!results.some((r) => r.ok)) return;
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["me", "calendar"] }),
        queryClient.invalidateQueries({ queryKey: ["me", "books"] }),
        queryClient.invalidateQueries({ queryKey: ["me", "year-shelf"] }),
      ]);
    },
  });
}
