import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { searchBooks } from "./books";

const FIVE_MINUTES = 5 * 60_000;

/**
 * 도서 검색 쿼리. 디바운스한 검색어를 넘긴다.
 *
 * @example
 * const debouncedQuery = useDebouncedValue(input);
 * const { data, isFetching, error } = useBookSearch(debouncedQuery);
 *
 * - 공백만 있으면 요청하지 않는다 (enabled: false)
 * - 검색어가 바뀌면 TanStack Query가 이전 요청의 signal을 abort한다
 * - 새 결과가 오기 전까지 이전 결과를 보여 준다 (keepPreviousData)
 * - retry: false — 503(검색 한도 초과·외부 장애)을 다시 보내면 외부 API 예산만 더 쓴다
 */
export function useBookSearch(query: string, page = 1, size = 20) {
  const trimmed = query.trim();
  return useQuery({
    queryKey: ["books", "search", trimmed, page, size],
    queryFn: ({ signal }) => searchBooks({ query: trimmed, page, size }, signal),
    enabled: trimmed.length > 0,
    placeholderData: keepPreviousData,
    staleTime: FIVE_MINUTES,
    retry: false,
  });
}
