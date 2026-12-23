import { useMutation, useQueryClient } from "@tanstack/react-query";
import { updateNickname } from "./me";
import { meQueryOptions } from "./useMe";

/** 닉네임 변경 (#111). 응답을 내 정보 캐시에 바로 넣어 공유 이미지도 새 이름을 쓰게 한다 */
export function useUpdateNickname() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: updateNickname,
    onSuccess: (me) => queryClient.setQueryData(meQueryOptions.queryKey, me),
  });
}
