/**
 * 로그인 사용자 정보 (#66). GET /api/me → MeResponse(id, nickname, shelfVisibility)
 * 공유 이미지 제목 "[닉네임]의 2026 책장"에 쓴다.
 */
import { api } from "./client";

export type Me = {
  id: number;
  nickname: string;
  shelfVisibility: "PRIVATE" | "LINK" | "PUBLIC";
};

/** GET /api/me (로그인 사용자 기준) */
export function getMe(signal?: AbortSignal): Promise<Me> {
  return api<Me>("/me", { signal });
}
