import { useQuery } from "@tanstack/react-query";
import { todayKst } from "../shelf/date";
import { isPastYear } from "../shelf/year";
import { oncePerBook } from "../shelf/yearShelf";
import { ApiError } from "./client";
import { getYearShelf, type YearShelf } from "./yearShelf";

/**
 * 같은 책은 한 번만 (#107). 여기서 합쳐야 올해 책장·프로필·공유 이미지의 권수가 같다. 함수를 고정해 두면 응답이 바뀔 때만 다시 계산한다.
 * 지난 해에는 "지금 읽는 책"을 뺀다 (#119): 서버는 어느 해를 물어도 지금 읽는 책을 주지만 그 해 12월의 책이 아니다.
 */
const selectShelf = (shelf: YearShelf): YearShelf => {
  const once = oncePerBook(shelf);
  return isPastYear(shelf.year, todayKst()) ? { ...once, reading: [] } : once;
};

/**
 * 연간 책장 쿼리. 빠른 등록·하루 기록이 성공하면 ["me", "year-shelf"] 전체를 무효화한다.
 * 4xx(비로그인 401 등)는 다시 보내도 결과가 같아서 재시도하지 않는다. 그 밖(5xx·네트워크)은 1번만 재시도한다.
 */
export function useYearShelf(year: number, options: { deferInfo?: boolean } = {}) {
  const deferInfo = options.deferInfo ?? false;
  return useQuery({
    queryKey: deferInfo ? ["me", "year-shelf", year, "deferred"] : ["me", "year-shelf", year],
    queryFn: ({ signal }) => getYearShelf(year, signal, deferInfo),
    select: selectShelf,
    retry: (failureCount, error) =>
      !(error instanceof ApiError && error.status < 500) && failureCount < 1,
  });
}
