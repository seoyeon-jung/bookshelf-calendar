import { useMutation, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { applyStatusChange } from "../shelf/library";
import {
  addBook,
  changeBookStatus,
  rereadBook,
  type ChangeStatusResponse,
  type MyBookListResponse,
  type UserBookStatus,
} from "./myBooks";

/**
 * 서재 목록(["me","books",...] 전체)과 연간 책장(12월 선반 끝의 지금 읽는 책)을 무효화한다.
 * 읽는 중 책이 늘어나는 요청(담기·읽는 중으로 바꾸기·다시 읽기) 공통
 */
function invalidateShelf(queryClient: QueryClient) {
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: ["me", "books"] }),
    queryClient.invalidateQueries({ queryKey: ["me", "year-shelf"] }),
  ]);
}

/**
 * 서재 담기 mutation (#71, 기록 화면 검색에서 읽는 중으로 담기).
 * retry 없음: 409·400은 다시 보내도 같고, 다시 보내기는 사용자가 버튼으로 한다 (중복 담기 방지).
 */
export function useAddBook() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: addBook,
    retry: false,
    onSuccess: () => invalidateShelf(queryClient),
  });
}

/** 이미 서재에 있는 책을 읽는 중으로: 읽고 싶음이면 상태 변경(PATCH), 다 읽음이면 다시 읽기(POST .../reread) */
export type ResumeBookRequest = { userBookId: number; action: "start-reading" | "reread" };

/** 읽는 중으로 바꾸기·다시 읽기 mutation. retry 없음 (useAddBook과 같은 이유) */
export function useResumeBook() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ userBookId, action }: ResumeBookRequest) =>
      action === "reread" ? rereadBook(userBookId) : changeBookStatus(userBookId, "READING"),
    retry: false,
    onSuccess: () => invalidateShelf(queryClient),
  });
}

/** 서재·달력에서 상태 바꾸기 (#93): status면 PATCH, reread면 다 읽은 책 다시 읽기(POST .../reread) */
export type ChangeStatusRequest =
  | { userBookId: number; status: UserBookStatus; reread?: never }
  | { userBookId: number; reread: true; status?: never };

/**
 * 상태 바꾸기 mutation (#93). retry 없음 (useAddBook과 같은 이유).
 * 서재 목록·연간 책장에 더해 달력도 무효화한다: 완독·다시 읽기로 회독이 바뀌면 달력 기록의 회독 표시가 달라질 수 있다.
 * onChanged는 무효화(다시 불러오기)보다 먼저 부른다: 다시 불러온 뒤 그 책이 목록에서 빠지면 버튼이 사라져
 * mutate에 넘긴 onSuccess는 불리지 않으므로, 결과 문구를 부모에 남기려면 이 시점이어야 한다.
 * 서버가 저장했다고 답하면 받아 둔 목록부터 고치고(#142), 다시 불러오기는 기다리지 않는다.
 * 누르자마자 고치지는 않는다: 10권 초과(409)처럼 거절되면 바뀌었다가 되돌아가 보인다
 */
export function useChangeBookStatus(onChanged?: (res: ChangeStatusResponse, req: ChangeStatusRequest) => void) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (req: ChangeStatusRequest) =>
      req.reread ? rereadBook(req.userBookId) : changeBookStatus(req.userBookId, req.status),
    retry: false,
    onSuccess: (res, req) => {
      onChanged?.(res, req);
      // 키는 ["me", "books", 상태 | "ALL", ("deferred")] (useMyBooks)
      for (const [key] of queryClient.getQueriesData<MyBookListResponse>({ queryKey: ["me", "books"] })) {
        queryClient.setQueryData<MyBookListResponse>(
          key,
          (list) => list && { ...list, items: applyStatusChange(list.items, res, String(key[2])) },
        );
      }
      void invalidateShelf(queryClient);
      void queryClient.invalidateQueries({ queryKey: ["me", "calendar"] });
    },
  });
}
