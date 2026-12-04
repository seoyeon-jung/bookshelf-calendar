import { api } from "./client";

/** 하루 기록 요청. 사용자와 회독은 서버가 정한다 (userId·cycleId를 보내지 않는다) */
export type CreateLogRequest = {
  userBookId: number;
  /** yyyy-MM-dd (KST 기준 오늘 이하) */
  readDate: string;
  startPage: number | null;
  endPage: number | null;
  memo: string | null;
};

/** 하루 기록 응답. 도서 정보는 없다 */
export type LogResponse = {
  logId: number;
  userBookId: number;
  cycleNo: number;
  readDate: string;
  startPage: number | null;
  endPage: number | null;
  memo: string | null;
};

/** POST /api/me/logs: 책 한 권의 하루 기록 (로그인 사용자 기준, 그 책의 현재 회독에 붙는다) */
export function createLog(body: CreateLogRequest): Promise<LogResponse> {
  return api<LogResponse>("/me/logs", {
    method: "POST",
    body: JSON.stringify(body),
  });
}
