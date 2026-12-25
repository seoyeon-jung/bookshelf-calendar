import { useMutation, useQueryClient } from "@tanstack/react-query";
import { updateAvatar, updateShelfTheme } from "./me";
import { meQueryOptions } from "./useMe";

/** 서재 디자인 변경 (#146). 응답을 내 정보 캐시에 바로 넣으면 App이 화면 전체의 색을 바꾼다 */
export function useUpdateShelfTheme() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: updateShelfTheme,
    onSuccess: (me) => queryClient.setQueryData(meQueryOptions.queryKey, me),
  });
}

/** 프로필 캐릭터 변경 (#146). null이면 달마다 그 달의 띠 동물 */
export function useUpdateAvatar() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: updateAvatar,
    onSuccess: (me) => queryClient.setQueryData(meQueryOptions.queryKey, me),
  });
}
