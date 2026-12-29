/**
 * 로그인 사용자 정보 (#66, #111). GET /api/me → MeResponse(id, nickname, shelfVisibility, joinedAt, shelfTheme, avatar)
 * 프로필 화면과 공유 이미지 제목 "[닉네임]의 2026 책장"에 쓴다.
 */
import type { AvatarKey, ShelfTheme } from "../shelf/theme";
import { api } from "./client";

export type Me = {
  id: number;
  nickname: string;
  shelfVisibility: "PRIVATE" | "LINK" | "PUBLIC";
  /** 가입한 날 yyyy-MM-dd */
  joinedAt: string;
  /** 서재 디자인 (#146) */
  shelfTheme: ShelfTheme;
  /** 고른 프로필 캐릭터. null이면 달마다 그 달의 띠 동물 */
  avatar: AvatarKey | null;
};

/** GET /api/me (로그인 사용자 기준) */
export function getMe(signal?: AbortSignal): Promise<Me> {
  return api<Me>("/me", { signal });
}

/** PATCH /api/me. 내 닉네임을 바꾸고 바뀐 정보를 받는다 (#111) */
export function updateNickname(nickname: string): Promise<Me> {
  return api<Me>("/me", { method: "PATCH", body: JSON.stringify({ nickname }) });
}

/** PATCH /api/me/shelf-theme. 내 서재 디자인을 바꾸고 바뀐 정보를 받는다 (#146) */
export function updateShelfTheme(shelfTheme: ShelfTheme): Promise<Me> {
  return api<Me>("/me/shelf-theme", { method: "PATCH", body: JSON.stringify({ shelfTheme }) });
}

/** PATCH /api/me/avatar. null이면 고른 것을 지운다 (#146) */
export function updateAvatar(avatar: AvatarKey | null): Promise<Me> {
  return api<Me>("/me/avatar", { method: "PATCH", body: JSON.stringify({ avatar }) });
}

/** DELETE /api/me. 내 계정과 기록을 모두 지운다 (#124). kakaoUnlinked가 false면 카카오 쪽 연결만 남아 있을 수 있다 */
export function withdraw(): Promise<{ kakaoUnlinked: boolean }> {
  return api<{ kakaoUnlinked: boolean }>("/me", { method: "DELETE" });
}
