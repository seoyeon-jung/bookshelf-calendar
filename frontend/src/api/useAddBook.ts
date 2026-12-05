import { useMutation, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { addBook, changeBookStatus, rereadBook } from "./myBooks";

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
