/**
 * 로그인 사용자 정보 (#66, #111). GET /api/me → MeResponse(id, nickname, shelfVisibility, joinedAt)
 * 프로필 화면과 공유 이미지 제목 "[닉네임]의 2026 책장"에 쓴다.
 */
import { api } from "./client";

export type Me = {
  id: number;
  nickname: string;
  shelfVisibility: "PRIVATE" | "LINK" | "PUBLIC";
  /** 가입한 날 yyyy-MM-dd */
  joinedAt: string;
};

/** GET /api/me (로그인 사용자 기준) */
export function getMe(signal?: AbortSignal): Promise<Me> {
  return api<Me>("/me", { signal });
}

/** PATCH /api/me. 내 닉네임을 바꾸고 바뀐 정보를 받는다 (#111) */
export function updateNickname(nickname: string): Promise<Me> {
  return api<Me>("/me", { method: "PATCH", body: JSON.stringify({ nickname }) });
}

/** DELETE /api/me. 내 계정과 기록을 모두 지운다 (#124). kakaoUnlinked가 false면 카카오 쪽 연결만 남아 있을 수 있다 */
export function withdraw(): Promise<{ kakaoUnlinked: boolean }> {
  return api<{ kakaoUnlinked: boolean }>("/me", { method: "DELETE" });
}
