import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { deleteBook, getDeletePreview } from "./myBooks";

/**
 * 서재에서 뺄 때 함께 지워지는 기록 수 (#128). 확인을 누른 뒤에만 부른다.
 * 방금 남긴 기록까지 세도록 캐시를 다시 쓰지 않는다
 */
export function useDeletePreview(userBookId: number, enabled: boolean) {
  return useQuery({
    queryKey: ["me", "delete-preview", userBookId],
    queryFn: ({ signal }) => getDeletePreview(userBookId, signal),
    enabled,
    staleTime: 0,
    gcTime: 0,
  });
}

/**
 * 서재에서 빼기 mutation (#128). retry 없음: 지운 뒤 다시 보내면 404다.
 * onDeleted는 다시 불러오기보다 먼저 부른다: 목록에서 책이 빠지면 버튼이 사라져 mutate에 넘긴 onSuccess는 불리지 않는다.
 * 책과 함께 기록·완독도 지워지므로 서재, 달력, 연간 책장(프로필 숫자 포함)을 모두 다시 불러온다
 */
export function useDeleteBook(onDeleted: () => void) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: deleteBook,
    retry: false,
    onSuccess: () => {
      onDeleted();
      return Promise.all(
        ["books", "calendar", "year-shelf"].map((key) => queryClient.invalidateQueries({ queryKey: ["me", key] })),
      );
    },
  });
}
