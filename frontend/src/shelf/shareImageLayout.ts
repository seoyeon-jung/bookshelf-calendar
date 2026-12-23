/**
 * 공유 이미지 배치 계산 (#54, #66 새 디자인, 기획서 4.8). 좌표·크기·문구만 계산하고 DOM·canvas는 쓰지 않는다.
 * 그리기는 shareImageDraw.ts가 이 결과를 그대로 칠한다. 확인 스크립트(Node)에서도 import한다.
 *
 * 디자인 시안 'ShareImage'(360×640)를 1080 기준으로 키운 배치:
 * 왼쪽 위 로고 → 큰 "2026" + "[닉네임]의/책장" → 나무 틀 안 두 열(1~6월 | 7~12월) → 숫자 3개 → 하단 문구.
 * 달 모름 책은 선반에 그리지 않고 "올해 꽂은 책" 숫자(서버 totalFinished)에만 들어간다.
 *
 * 책등 두께·"+N"·눕힌 책 규칙은 화면과 같게, 화면 단위(390px 기준 px)로 fitSpines 등을 호출한 뒤
 * 배율(scale)을 곱해 캔버스 좌표로 바꾼다.
 */
import type { YearShelf } from "../api/yearShelf.ts";
import { spineHeight } from "./spineSize.ts";
import {
  MORE_BADGE_WIDTH,
  SHELF_SPINE_AREA,
  YEAR_SPINE_GAP,
  fitSpines,
  lyingStackWidth,
  lyingThickness,
  propKind,
  yearStats,
  type PropKind,
  type StatsInput,
} from "./yearShelf.ts";

export type ShareRatio = "9x16" | "1x1";

export const CANVAS_SIZE: Record<ShareRatio, { width: number; height: number }> = {
  "9x16": { width: 1080, height: 1920 },
  "1x1": { width: 1080, height: 1080 },
};

/** 글꼴 역할. title = --font-title, body = --font-body, logo = --font-logo */
export type FontRole = "title" | "body" | "logo";

/**
 * 글자 폭 측정 (브라우저: ctx.measureText, 확인 스크립트: 가짜 함수).
 * font·weight를 생략하면 책등 세로 제목 글꼴(body 500)로 잰다.
 */
export type Measure = (text: string, fontPx: number, font?: FontRole, weight?: number) => number;

/** 그리기에 필요한 연간 책장 응답 필드 (useYearShelf 응답을 그대로 넘긴다) */
export type ShareInput = Pick<YearShelf, "year" | "months" | "someday" | "reading" | "summary" | "attribution"> & {
  /** 지난 해 책장이면 "올해"라고 쓰지 않는다 (#119) */
  pastYear?: boolean;
};

export type Rect = { x: number; y: number; w: number; h: number };

export type TextBox = {
  text: string;
  x: number;
  /** 글자 기준선 */
  y: number;
  fontPx: number;
  align: "left" | "center" | "right";
  font: FontRole;
  weight: number;
};

export type SpineBox = Rect & {
  /** 책등 색 토큰 번호 1~6 (--spine-N) */
  colorIndex: number;
  /** 2회독 이상: 책등 윗줄 */
  reread: boolean;
  /** 잘린 세로 제목. 제목이 없거나 책등이 가늘면 null (색만) */
  title: string | null;
  /** 세로 제목 글자 크기(px). 제목이 null이면 0 */
  fontPx: number;
};

export type LyingBox = Rect & { colorIndex: number };

export type MoreBadge = { x: number; w: number; /** 글자 기준선 */ y: number; text: string; fontPx: number };

export type ShelfBox = {
  /** 1~12월 */
  key: number;
  /** 뒤판 왼쪽 위 달 이름 "3월" */
  label: TextBox;
  /** 선반 한 칸 전체 (뒤판 + 받침) */
  row: Rect;
  /** 밝은 뒤판 */
  body: Rect;
  /** 책등이 서는 영역 (바닥 = 받침 윗면) */
  area: Rect;
  /** 받침 */
  board: Rect;
  spines: SpineBox[];
  more: MoreBadge | null;
  /** 지금 읽는 책 (12월 선반 끝, 아래에서 위로) */
  lying: LyingBox[];
  /** 책이 없는 달의 소품 */
  prop: { kind: PropKind; box: Rect } | null;
};

export type StatBox = { value: TextBox; label: TextBox };

export type ShareLayout = {
  ratio: ShareRatio;
  width: number;
  height: number;
  /** 화면 px → 캔버스 px 배율 (책등) */
  scale: number;
  /** 데이터 문구: "책벌레의 2026 책장", 닉네임이 없으면 "나의 2026 책장" (닉네임은 자르지 않는다) */
  titleText: string;
  /** 로고: 책 아이콘(32×32 viewBox를 icon 크기로) + "독서잉" */
  logo: { icon: Rect; text: TextBox };
  /** 큰 "2026" */
  year: TextBox;
  /** "2026" 오른쪽 두 줄: "[닉네임]의" / "책장" */
  owner: [TextBox, TextBox];
  /** 두 열을 감싸는 나무 틀 */
  frame: Rect & { radius: number; edge: number };
  /** 뒤판 위쪽 모서리 반지름 */
  panelRadius: number;
  shelves: ShelfBox[];
  /** 올해 꽂은 책 / 가장 많이 읽은 달 / 다시 읽은 책 */
  stats: [StatBox, StatBox, StatBox];
  /** "독서잉에서 나만의 2026 책장" (서비스 주소는 배포 후) */
  footer: TextBox;
  attribution: TextBox;
};

/** 세로 제목 위아래 여백(px, 캔버스). 그리기도 같은 값으로 시작 위치를 정한다 */
export const TITLE_PAD = 6;
/** 세로 제목 최소·최대 글자 크기(px, 캔버스) */
const TITLE_MIN_FONT = 10;
const TITLE_MAX_FONT = 18;

/** 공유 이미지 출처 표기 (작게, 고정 문구) */
export const SHARE_ATTRIBUTION = "도서 정보: 예스24";

/** 소품 기준 크기(화면 px) */
const PROP_SIZE: Record<PropKind, { w: number; h: number }> = {
  plant: { w: 20, h: 44 },
  bookend: { w: 22, h: 34 },
  frame: { w: 34, h: 40 },
};

type Grid = {
  /** 책등 배율 */
  scale: number;
  padX: number;
  /** 로고 아이콘 위치(위)·크기, 글자 크기·간격·기준선 */
  logoTop: number;
  logoIcon: number;
  logoFont: number;
  logoGap: number;
  logoBaseline: number;
  /** "2026" 글자 크기·기준선 */
  yearFont: number;
  yearBaseline: number;
  /** 닉네임 두 줄 글자 크기, "2026"과의 간격, 줄 간격 */
  ownerFont: number;
  ownerGap: number;
  ownerLineH: number;
  /** 나무 틀 위치·안쪽 여백·반지름·안쪽 테두리 두께, 열 간격 */
  frameTop: number;
  framePad: number;
  frameRadius: number;
  frameEdge: number;
  colGap: number;
  /** 뒤판 높이·반지름, 받침 높이, 칸 사이 간격 */
  panelH: number;
  panelRadius: number;
  boardH: number;
  rowGap: number;
  /** 뒤판 안쪽 좌우 여백, 달 이름 칸 너비·간격·글자 크기·기준선(뒤판 위에서) */
  innerPadX: number;
  labelW: number;
  labelGap: number;
  labelFont: number;
  labelBaseline: number;
  /** 숫자 3개: 열 간격, 값 기준선·최대/최소 글자 크기, 이름 기준선·글자 크기 */
  statsGap: number;
  statValueY: number;
  statValueFont: number;
  statValueMin: number;
  statLabelY: number;
  statLabelFont: number;
  /** 하단 문구 기준선·글자 크기 */
  footerY: number;
  footerFont: number;
};

const GRID: Record<ShareRatio, Grid> = {
  // 시안 360×640 × 3. 틀 480 + 24×2 + 6×126 + 5×12 = 1344 < 숫자 윗선 1404
  "9x16": {
    scale: 1.8,
    padX: 66,
    logoTop: 84,
    logoIcon: 60,
    logoFont: 51,
    logoGap: 18,
    logoBaseline: 132,
    yearFont: 192,
    yearBaseline: 340,
    ownerFont: 51,
    ownerGap: 30,
    ownerLineH: 66,
    frameTop: 480,
    framePad: 24,
    frameRadius: 24,
    frameEdge: 6,
    colGap: 30,
    panelH: 114,
    panelRadius: 6,
    boardH: 12,
    rowGap: 12,
    innerPadX: 15,
    labelW: 60,
    labelGap: 6,
    labelFont: 27,
    labelBaseline: 33,
    statsGap: 24,
    statValueY: 1470,
    statValueFont: 66,
    statValueMin: 36,
    statLabelY: 1530,
    statLabelFont: 30,
    footerY: 1860,
    footerFont: 30,
  },
  // 같은 디자인을 줄인 배치. 틀 300 + 18×2 + 6×86 + 5×6 = 882 < 숫자 윗선 892
  "1x1": {
    scale: 1.25,
    padX: 60,
    logoTop: 48,
    logoIcon: 48,
    logoFont: 40,
    logoGap: 14,
    logoBaseline: 86,
    yearFont: 128,
    yearBaseline: 230,
    ownerFont: 36,
    ownerGap: 24,
    ownerLineH: 47,
    frameTop: 300,
    framePad: 18,
    frameRadius: 18,
    frameEdge: 4,
    colGap: 24,
    panelH: 78,
    panelRadius: 5,
    boardH: 8,
    rowGap: 6,
    innerPadX: 12,
    labelW: 48,
    labelGap: 6,
    labelFont: 22,
    labelBaseline: 26,
    statsGap: 24,
    statValueY: 940,
    statValueFont: 48,
    statValueMin: 28,
    statLabelY: 978,
    statLabelFont: 24,
    footerY: 1036,
    footerFont: 24,
  },
};

/** 색 토큰 키("spine-3") → 번호 3. 모르는 값이면 1 (spineColorVar와 같은 규칙) */
export function spineColorIndex(key: string): number {
  const n = Number(/^spine-(\d)$/.exec(key)?.[1]);
  return n >= 1 && n <= 6 ? n : 1;
}

/** 저장 파일 이름. 예: 독서잉-2026-책장-9x16.png */
export function shareFileName(year: number, ratio: ShareRatio): string {
  return `독서잉-${year}-책장-${ratio}.png`;
}

/** 글자 상자 (기준선 위로 글자 크기, 아래로 1/4). 확인 스크립트의 경계·겹침 검사에 쓴다 */
export function textBounds(box: TextBox, measure: Measure): Rect {
  const w = measure(box.text, box.fontPx, box.font, box.weight);
  const x = box.align === "left" ? box.x : box.align === "center" ? box.x - w / 2 : box.x - w;
  return { x, y: box.y - box.fontPx, w, h: box.fontPx * 1.25 };
}

/** 책등 두께(캔버스 px)에 맞는 세로 제목 글자 크기. 너무 가늘면(글자 10px 미만) null = 제목 생략 */
export function spineTitleFont(spineWidth: number): number | null {
  const px = Math.min(TITLE_MAX_FONT, Math.floor(spineWidth * 0.7));
  return px >= TITLE_MIN_FONT ? px : null;
}

/** 앞에서부터 n글자(코드 포인트) + "…" + suffix 가운데 maxLen에 들어가는 가장 긴 것. 없으면 null */
function truncateToFit(chars: string[], suffix: string, fits: (text: string) => boolean): string | null {
  for (let n = chars.length - 1; n >= 1; n--) {
    const cut = `${chars.slice(0, n).join("").trimEnd()}…${suffix}`;
    if (fits(cut)) return cut;
  }
  return null;
}

/**
 * 세로 제목을 maxLen 안에 맞춘다. 다 들어가면 그대로, 아니면 뒤에서부터 잘라 "…"을 붙인다.
 * 글자는 코드 포인트 단위로 자른다 (서로게이트 쌍을 쪼개지 않는다).
 * 제목이 없거나, 한 글자 + "…"도 안 들어가면 null.
 */
export function fitVerticalTitle(title: string | null, maxLen: number, fontPx: number, measure: Measure): string | null {
  const text = title?.trim() ?? "";
  if (text === "") return null;
  if (measure(text, fontPx) <= maxLen) return text;
  return truncateToFit(Array.from(text), "", (t) => measure(t, fontPx) <= maxLen);
}

/**
 * "2026" 옆 첫 줄 "[닉네임]의" (--font-title 400). 길면 닉네임을 코드 포인트 단위로 잘라 "…의".
 * 닉네임이 없거나(공백 포함), 한 글자 + "…의"도 안 들어가면 "나의".
 */
export function fitOwnerLine(nickname: string | null | undefined, maxW: number, fontPx: number, measure: Measure): string {
  const nick = nickname?.trim() ?? "";
  if (nick === "") return "나의";
  const fits = (t: string) => measure(t, fontPx, "title", 400) <= maxW;
  const full = `${nick}의`;
  if (fits(full)) return full;
  return truncateToFit(Array.from(nick), "의", fits) ?? "나의";
}

/** 숫자 3개 문구 (#58 yearStats 재사용). 달을 아는 완독이 없으면 "-". 완독 0권이면 0권·-·0권 */
export function shareStats(summary: StatsInput): { total: string; mostRead: string; reread: string } {
  const s = yearStats(summary);
  if (s.empty) return { total: "0권", mostRead: "-", reread: "0권" };
  return { total: s.total, mostRead: s.mostRead ?? "-", reread: s.reread };
}

/**
 * 숫자 값(--font-title 700)을 maxW 안에 맞춘다. 글자를 maxPx부터 minPx까지 줄이고,
 * 최소 크기로도 넘치면 코드 포인트 단위로 잘라 "…" (동률 달이 많을 때).
 */
export function fitStatValue(
  text: string,
  maxW: number,
  maxPx: number,
  minPx: number,
  measure: Measure,
): { text: string; fontPx: number } {
  for (let px = maxPx; px >= minPx; px--) {
    if (measure(text, px, "title", 700) <= maxW) return { text, fontPx: px };
  }
  const cut = truncateToFit(Array.from(text), "", (t) => measure(t, minPx, "title", 700) <= maxW);
  return { text: cut ?? "…", fontPx: minPx };
}

type ShelfSource = {
  key: number;
  books: ShareInput["months"][number]["books"];
  reading: ShareInput["reading"];
};

/** 선반 한 칸 배치. x0~x0+width 가로, top부터 세로 */
function layoutShelf(src: ShelfSource, g: Grid, x0: number, width: number, top: number, measure: Measure): ShelfBox {
  const S = g.scale;
  const spineArea = SHELF_SPINE_AREA * S;
  const body: Rect = { x: x0, y: top, w: width, h: g.panelH };
  const areaX = x0 + g.innerPadX + g.labelW + g.labelGap;
  const area: Rect = { x: areaX, y: top + g.panelH - spineArea, w: x0 + width - g.innerPadX - areaX, h: spineArea };
  const board: Rect = { x: x0, y: top + g.panelH, w: width, h: g.boardH };
  const row: Rect = { x: x0, y: top, w: width, h: g.panelH + g.boardH };
  const floor = area.y + area.h;

  const label: TextBox = {
    text: `${src.key}월`,
    x: x0 + g.innerPadX,
    y: top + g.labelBaseline,
    fontPx: g.labelFont,
    align: "left",
    font: "body",
    weight: 700,
  };

  // 화면 단위로 fitSpines (눕힌 책 더미 너비를 먼저 뺀다)
  const lengths = src.reading.map((b) => spineHeight(b.heightLevel));
  const fit = fitSpines(src.books.length, Math.max(0, area.w / S - lyingStackWidth(lengths)));
  const step = (fit.width + YEAR_SPINE_GAP) * S;

  const spines: SpineBox[] = src.books.slice(0, fit.visible).map((b, i) => {
    const w = fit.width * S;
    const h = spineHeight(b.heightLevel) * S;
    const fontPx = spineTitleFont(w);
    const title = fontPx === null ? null : fitVerticalTitle(b.title, h - 2 * TITLE_PAD, fontPx, measure);
    return {
      x: area.x + i * step,
      y: floor - h,
      w,
      h,
      colorIndex: spineColorIndex(b.color),
      reread: b.cycleNo >= 2,
      title,
      fontPx: title === null ? 0 : (fontPx ?? 0),
    };
  });

  const more: MoreBadge | null =
    fit.hidden > 0
      ? {
          x: area.x + fit.visible * step,
          w: MORE_BADGE_WIDTH * S,
          y: floor - 2 * S,
          text: `+${fit.hidden}`,
          fontPx: Math.round(10 * S),
        }
      : null;

  const thickness = lyingThickness(src.reading.length) * S;
  const stackX = area.x + area.w - (lengths.length > 0 ? Math.max(...lengths) : 0) * S;
  const lying: LyingBox[] = src.reading.map((b, i) => ({
    x: stackX,
    y: floor - (i + 1) * thickness,
    w: lengths[i] * S,
    h: thickness,
    colorIndex: spineColorIndex(b.color),
  }));

  let prop: ShelfBox["prop"] = null;
  if (src.books.length === 0 && src.reading.length === 0) {
    const kind = propKind(src.key);
    const size = PROP_SIZE[kind];
    const w = size.w * S;
    const h = size.h * S;
    const x =
      kind === "plant" ? area.x + 24 * S : kind === "bookend" ? area.x + area.w * 0.55 : area.x + area.w - w - 24 * S;
    prop = { kind, box: { x, y: floor - h, w, h } };
  }

  return { key: src.key, label, row, body, area, board, spines, more, lying, prop };
}

/**
 * 공유 이미지 배치 (9:16·1:1 같은 디자인).
 * - 1~6월 왼쪽 열, 7~12월 오른쪽 열을 나무 틀로 감싼다. 달 모름 책은 선반에 그리지 않는다
 * - 지금 읽는 책은 12월 선반 끝에 눕힌다
 * - nickname이 없으면(실패 포함) "나의 2026 책장"
 */
export function layoutShareImage(
  data: ShareInput,
  ratio: ShareRatio,
  measure: Measure,
  nickname?: string | null,
): ShareLayout {
  const g = GRID[ratio];
  const { width, height } = CANVAS_SIZE[ratio];
  const contentW = width - 2 * g.padX;
  const contentRight = width - g.padX;

  // 머리말: 로고 → "2026" + 닉네임 두 줄
  const logoIcon: Rect = { x: g.padX, y: g.logoTop, w: g.logoIcon, h: g.logoIcon };
  const logoText: TextBox = {
    text: "독서잉",
    x: g.padX + g.logoIcon + g.logoGap,
    y: g.logoBaseline,
    fontPx: g.logoFont,
    align: "left",
    font: "logo",
    weight: 400,
  };
  const yearText = String(data.year);
  const year: TextBox = {
    text: yearText,
    x: g.padX,
    y: g.yearBaseline,
    fontPx: g.yearFont,
    align: "left",
    font: "title",
    weight: 700,
  };
  const ownerX = g.padX + measure(yearText, g.yearFont, "title", 700) + g.ownerGap;
  const ownerLine = fitOwnerLine(nickname, contentRight - ownerX, g.ownerFont, measure);
  const ownerBox = (text: string, y: number): TextBox => ({
    text,
    x: ownerX,
    y,
    fontPx: g.ownerFont,
    align: "left",
    font: "title",
    weight: 400,
  });
  const nick = nickname?.trim() ?? "";
  const titleText = nick === "" ? `나의 ${data.year} 책장` : `${nick}의 ${data.year} 책장`;

  // 나무 틀 + 두 열 6줄
  const colW = (contentW - 2 * g.framePad - g.colGap) / 2;
  const pitch = g.panelH + g.boardH + g.rowGap;
  const frameH = 2 * g.framePad + 6 * (g.panelH + g.boardH) + 5 * g.rowGap;
  const frame = { x: g.padX, y: g.frameTop, w: contentW, h: frameH, radius: g.frameRadius, edge: g.frameEdge };

  const shelves: ShelfBox[] = data.months.map(({ month, books }, i) => {
    const col = i < 6 ? 0 : 1;
    const rowIndex = i % 6;
    const src: ShelfSource = { key: month, books, reading: month === 12 ? data.reading : [] };
    const x0 = g.padX + g.framePad + col * (colW + g.colGap);
    return layoutShelf(src, g, x0, colW, g.frameTop + g.framePad + rowIndex * pitch, measure);
  });

  // 숫자 3개 (한 줄)
  const statW = (contentW - 2 * g.statsGap) / 3;
  const s = shareStats(data.summary);
  const statItems: [string, string][] = [
    [s.total, data.pastYear ? "꽂은 책" : "올해 꽂은 책"],
    [s.mostRead, "가장 많이 읽은 달"],
    [s.reread, "다시 읽은 책"],
  ];
  const stats = statItems.map(([value, name], i): StatBox => {
    const cx = g.padX + i * (statW + g.statsGap) + statW / 2;
    const fitted = fitStatValue(value, statW, g.statValueFont, g.statValueMin, measure);
    return {
      value: { text: fitted.text, x: cx, y: g.statValueY, fontPx: fitted.fontPx, align: "center", font: "title", weight: 700 },
      label: { text: name, x: cx, y: g.statLabelY, fontPx: g.statLabelFont, align: "center", font: "body", weight: 400 },
    };
  }) as [StatBox, StatBox, StatBox];

  const footerBase = { y: g.footerY, fontPx: g.footerFont, font: "body", weight: 400 } as const;
  return {
    ratio,
    width,
    height,
    scale: g.scale,
    titleText,
    logo: { icon: logoIcon, text: logoText },
    year,
    owner: [ownerBox(ownerLine, g.yearBaseline), ownerBox("책장", g.yearBaseline + g.ownerLineH)],
    frame,
    panelRadius: g.panelRadius,
    shelves,
    stats,
    footer: { text: `독서잉에서 나만의 ${data.year} 책장`, x: g.padX, align: "left", ...footerBase },
    attribution: { text: SHARE_ATTRIBUTION, x: contentRight, align: "right", ...footerBase },
  };
}
