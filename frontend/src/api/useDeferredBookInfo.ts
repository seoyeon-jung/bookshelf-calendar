import { useQueries, useQueryClient } from "@tanstack/react-query";
import { chunkIds, infoStaleTime } from "../shelf/deferredInfo";
import { getBookInfos, type MyBookInfoItem } from "./myBooks";

/** 서버 도서 정보 캐시(1시간)보다 짧게 둔다 (#98 D안: 같은 세션에서 다시 들어오면 바로 보인다) */
const INFO_STALE_TIME = 30 * 60_000;

const keyOf = (ids: number[]) => ["me", "book-info", ids.join(",")];

/**
 * PENDING인 책의 도서 정보를 10권씩 **차례로** 채운다 (#98 점진 로딩).
 * 한꺼번에 보내면 YES24 초당 10건 제한에 걸려 서버가 일부를 "정보 없음"으로 돌려주므로, 앞 묶음이 끝나야 다음 묶음을 보낸다.
 * 실패한 묶음은 다시 보내지 않고 넘어간다 (그 책들은 settled 후 "잠시 후 다시"로 보인다).
 * @return fills: userBookId → 결과, settled: 모든 묶음이 끝남 (빈 목록이면 바로 true)
 */
export function useDeferredBookInfo(pendingIds: number[]) {
  const queryClient = useQueryClient();
  const chunks = chunkIds(pendingIds);
  const isSettled = (ids: number[]) => {
    const status = queryClient.getQueryState(keyOf(ids))?.status;
    return status === "success" || status === "error";
  };
  const results = useQueries({
    queries: chunks.map((ids, i) => ({
      queryKey: keyOf(ids),
      queryFn: ({ signal }: { signal: AbortSignal }) => getBookInfos(ids, signal),
      // 다음 묶음이 켜지는 원리: 앞 묶음 쿼리도 이 useQueries가 구독하고, 아래에서 모든 결과의 data·isSuccess·isError를
      // 읽으므로(TanStack의 tracked props) 앞 묶음이 끝나면 이 훅이 다시 그려지고 그때 enabled가 true가 된다.
      // 아래 fills·settled 계산을 combine 등으로 바꿔 결과를 읽지 않게 되면 다음 묶음이 켜지지 않으니 함께 확인할 것 (#98 리뷰)
      enabled: i === 0 || isSettled(chunks[i - 1]),
      // 실패(TEMPORARY)가 섞인 묶음은 붙잡지 않는다: 서버는 실패를 캐시하지 않으므로 다시 들어오면 다시 요청한다 (#98 리뷰)
      staleTime: (query: { state: { data?: { items: MyBookInfoItem[] } } }) =>
        infoStaleTime(query.state.data?.items, INFO_STALE_TIME),
      retry: false,
    })),
  });

  const fills = new Map<number, MyBookInfoItem>();
  for (const result of results) {
    for (const item of result.data?.items ?? []) fills.set(item.userBookId, item);
  }
  const settled = results.every((r) => r.isSuccess || r.isError);
  return { fills, settled };
}
