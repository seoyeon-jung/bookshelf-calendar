/**
 * 서재 디자인 4가지와 프로필 캐릭터 16종 (#146). 이름은 서버 ShelfTheme·Avatar와 같다.
 * 디자인의 색은 styles/tokens.css의 [data-shelf="이름"] 묶음이 정한다.
 * (Node 확인 스크립트에서도 import하므로 확장자를 붙인 shelf/* 파일만 import한다)
 */
import { zodiacOf, type DecorKind } from "./decor.ts";

export const SHELF_THEMES = [
  { key: "CHAEKGADO", name: "책가도", hint: "진한 나무와 금색 선" },
  { key: "OAK", name: "참나무 책가도", hint: "밝고 따뜻한 나무" },
  { key: "CHAEKGEORI", name: "책거리", hint: "황토색 벽과 긴 선반" },
  { key: "SILK", name: "비단 책가도", hint: "깊은 칸과 비단 책" },
] as const;

export type ShelfTheme = (typeof SHELF_THEMES)[number]["key"];

/** 고르지 않았을 때의 디자인. 로그인 전 화면도 이 디자인이다 */
export const DEFAULT_SHELF_THEME: ShelfTheme = "CHAEKGADO";

export function shelfThemeName(theme: ShelfTheme): string {
  return SHELF_THEMES.find((t) => t.key === theme)?.name ?? "";
}

/** 고르기 화면 순서: 십이지신(1~12월) → 그 밖의 전통 캐릭터 */
export const AVATARS = [
  { key: "RAT", kind: "rat", name: "쥐" },
  { key: "OX", kind: "ox", name: "소" },
  { key: "TIGER", kind: "tiger", name: "호랑이" },
  { key: "RABBIT", kind: "rabbit", name: "토끼" },
  { key: "DRAGON", kind: "dragon", name: "용" },
  { key: "SNAKE", kind: "snake", name: "뱀" },
  { key: "HORSE", kind: "horse", name: "말" },
  { key: "SHEEP", kind: "sheep", name: "양" },
  { key: "MONKEY", kind: "monkey", name: "원숭이" },
  { key: "ROOSTER", kind: "rooster", name: "닭" },
  { key: "DOG", kind: "dog", name: "개" },
  { key: "PIG", kind: "pig", name: "돼지" },
  { key: "MAGPIE", kind: "magpie", name: "까치" },
  { key: "HAETAE", kind: "haetae", name: "해태" },
  { key: "DOKKAEBI", kind: "dokkaebi", name: "도깨비" },
  { key: "TURTLE", kind: "turtle", name: "거북" },
] as const satisfies readonly { key: string; kind: DecorKind; name: string }[];

export type AvatarKey = (typeof AVATARS)[number]["key"];

/** 그 날짜(yyyy-MM-dd)가 든 달의 띠 동물 */
export function monthAvatar(today: string): AvatarKey {
  return AVATARS[Number(today.slice(5, 7)) - 1].key;
}

/** 프로필 사진의 그림. 고르지 않았으면(null) 이번 달의 띠 동물 */
export function avatarKind(avatar: AvatarKey | null, today: string): DecorKind {
  return AVATARS.find((a) => a.key === avatar)?.kind ?? zodiacOf(Number(today.slice(5, 7)));
}
