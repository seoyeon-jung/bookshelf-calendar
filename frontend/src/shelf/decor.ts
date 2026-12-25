/**
 * 책장에 놓는 전통 캐릭터와 문방구 (#141). 그림은 assets/decor/<이름>.svg.
 * (Node 확인 스크립트에서도 import하므로 다른 파일을 import하지 않는다)
 */

/** 그림의 원래 크기(px). svg 파일의 width·height와 같다 */
export const DECOR_SIZE = {
  // 십이지신 (1월 쥐 ~ 12월 돼지)
  rat: { width: 82, height: 90 },
  ox: { width: 82, height: 92 },
  tiger: { width: 82, height: 88 },
  rabbit: { width: 82, height: 106 },
  dragon: { width: 82, height: 97 },
  snake: { width: 82, height: 88 },
  horse: { width: 82, height: 94 },
  sheep: { width: 82, height: 90 },
  monkey: { width: 82, height: 88 },
  rooster: { width: 82, height: 96 },
  dog: { width: 82, height: 88 },
  pig: { width: 82, height: 88 },
  // 그 밖의 전통 캐릭터
  magpie: { width: 82, height: 88 },
  haetae: { width: 82, height: 92 },
  dokkaebi: { width: 82, height: 91 },
  turtle: { width: 82, height: 88 },
  // 문방구와 도자기
  bottle: { width: 40, height: 86 },
  bowl: { width: 54, height: 40 },
  tea: { width: 66, height: 46 },
  coral: { width: 50, height: 92 },
  ink: { width: 64, height: 30 },
  brush: { width: 46, height: 84 },
  moon: { width: 62, height: 60 },
  wrap: { width: 62, height: 52 },
} as const;

export type DecorKind = keyof typeof DECOR_SIZE;

const ZODIAC: DecorKind[] = [
  "rat", "ox", "tiger", "rabbit", "dragon", "snake", "horse", "sheep", "monkey", "rooster", "dog", "pig",
];
/** 달과 상관없이 책장에 나오는 캐릭터 */
const FRIENDS: DecorKind[] = ["haetae", "rabbit", "dokkaebi", "tiger", "turtle", "magpie"];
const OBJECTS: DecorKind[] = ["bottle", "bowl", "tea", "coral", "ink", "brush", "moon", "wrap"];

/** 그 달의 띠 동물 (1~12월 = 쥐~돼지) */
export function zodiacOf(month: number): DecorKind {
  return ZODIAC[(((month - 1) % 12) + 12) % 12];
}

export function isCharacter(kind: DecorKind): boolean {
  return !OBJECTS.includes(kind);
}

/** 자리(최대 폭·높이) 안에서 비율을 지킨 크기. 원래 크기보다 키우려면 grow를 준다 */
export function fitDecor(kind: DecorKind, maxWidth: number, maxHeight: number, grow = 1): { width: number; height: number } {
  const { width, height } = DECOR_SIZE[kind];
  const scale = Math.max(0, Math.min(grow, maxWidth / width, maxHeight / height));
  return { width: width * scale, height: height * scale };
}

/**
 * 프로필 사진(지름 size인 동그라미) 안에서 그림의 크기와 위치. 얼굴이 가운데 오고 몸은 아래로 잘린다.
 * 귀·뿔·볏이 있는 그림은 그만큼 키가 크므로 위로 올려 얼굴 높이를 맞춘다
 */
export function avatarCrop(kind: DecorKind, size: number): { width: number; height: number; left: number; top: number } {
  const { width, height } = DECOR_SIZE[kind];
  const scale = (size * 0.94) / width;
  return { width: width * scale, height: height * scale, left: size * 0.03, top: size * 0.13 - (height - 88) * scale * 0.8 };
}

function rotate<T>(items: T[], by: number): T[] {
  const n = ((by % items.length) + items.length) % items.length;
  return [...items.slice(n), ...items.slice(0, n)];
}

/**
 * 한 달 책장에 놓을 캐릭터·소품 순서. 달로 정해서 다시 열어도 같다.
 * - 그 달의 띠 동물은 머리글의 프로필 사진에 있으므로 뺀다
 * - 호랑이와 까치는 함께 놓지 않는다 (두 캐릭터를 짝지은 유명한 작품과 겹쳐 보이지 않게)
 */
export function monthDecorPool(month: number): { friends: DecorKind[]; objects: DecorKind[] } {
  const friends = rotate(FRIENDS.filter((k) => k !== zodiacOf(month)), month).slice(0, 4);
  return {
    friends: friends.includes("tiger") ? friends.filter((k) => k !== "magpie") : friends,
    objects: rotate(OBJECTS, month * 3),
  };
}

/** 올해 책장의 남는 자리에 놓는 순서. 띠 동물은 책이 없는 달을 지키므로 뺀다 */
export const YEAR_DECOR: DecorKind[] = ["coral", "turtle", "bowl", "brush", "haetae", "tea", "bottle", "dokkaebi", "moon", "wrap"];
