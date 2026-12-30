import { api } from "./client";

/** 하루 기록 요청. 사용자와 회독은 서버가 정한다 (userId·cycleId를 보내지 않는다) */
export type CreateLogRequest = {
  userBookId: number;
  /** yyyy-MM-dd (KST 기준 오늘 이하) */
  readDate: string;
  startPage: number | null;
  endPage: number | null;
  memo: string | null;
  /** 이 기록과 함께 완독 (#94). 완독일 = readDate. 보내지 않으면 false */
  finished?: boolean;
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

/** 하루 기록 수정 요청. 쪽수·메모는 전체 교체 (null이면 지운다). 책은 바꾸지 않는다 */
export type UpdateLogRequest = {
  startPage: number | null;
  endPage: number | null;
  memo: string | null;
  /** 옮길 날짜 (#159). 보내지 않으면 그대로. 완독한 날의 기록이면 완독일도 함께 옮겨진다 */
  readDate?: string;
};

/** PATCH /api/me/logs/{logId}: 내 기록의 쪽수·메모·읽은 날짜 고치기. 남의 기록·없는 기록은 404 */
export function updateLog(logId: number, body: UpdateLogRequest): Promise<LogResponse> {
  return api<LogResponse>(`/me/logs/${logId}`, {
    method: "PATCH",
    body: JSON.stringify(body),
  });
}

/** DELETE /api/me/logs/{logId}: 내 기록 지우기 (204). 남의 기록·없는 기록은 404 */
export function deleteLog(logId: number): Promise<void> {
  return api<void>(`/me/logs/${logId}`, { method: "DELETE" });
}

/** POST /api/me/books/{userBookId}/finished-logs: 완독한 책에 읽은 날 추가 (#159). 상태와 완독 시점은 그대로다 */
export function addFinishedLog(userBookId: number, body: { cycleNo: number; readDate: string }): Promise<LogResponse> {
  return api<LogResponse>(`/me/books/${userBookId}/finished-logs`, {
    method: "POST",
    body: JSON.stringify(body),
  });
}
