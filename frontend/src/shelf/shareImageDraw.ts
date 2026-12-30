/**
 * 공유 이미지 그리기 (#54, #104, #141, #161). shareImageLayout의 배치 결과를 Canvas 2D로 칠한다.
 * - 색·폰트는 tokens.css 변수를 실행 시점에 getComputedStyle로 읽는다 (하드코딩하지 않는다)
 * - 웹폰트는 document.fonts.ready + 실제로 그릴 글자로 load한 뒤 그린다. 실패하거나 늦으면 대체 글꼴로 그린다
 * - 캔버스 크기는 devicePixelRatio와 상관없이 1080 기준 고정
 * - 책등 이미지는 crossOrigin으로 불러온다. 빼먹으면 브라우저가 캔버스를 파일로 바꾸지 못하게 막는다 (SecurityError)
 * 이미지는 브라우저 메모리에서만 만들고 서버로 보내지 않는다. 도서 제목·닉네임은 로그에 남기지 않는다.
 */
import logoMark from "../assets/logo-mark.svg";
import { decorUrl } from "../components/decorImages";
import type { Depth } from "./bookCase";
import { PUBLISHER } from "./colorSpine";
import type { DecorKind } from "./decor";
import {
  CANVAS_SIZE,
  SHARE_ATTRIBUTION,
  layoutShareImage,
  shareFileName,
  type BookBox,
  type DecorBox,
  type FontRole,
  type Rect,
  type ShareInput,
  type SharePage,
  type TextBox,
} from "./shareImageLayout";
import { isPlaceholderSpine } from "./spineImage";

/** 웹폰트를 기다리는 최대 시간(ms). 넘으면 대체 글꼴로 그린다 */
const FONT_TIMEOUT_MS = 3000;
/** 책등 이미지를 기다리는 최대 시간(ms). 넘은 책은 색 책으로 그린다 */
const SPINE_TIMEOUT_MS = 6000;

const TOKEN_NAMES = {
  frame: "--case-bg",
  plank: "--case-plank",
  line: "--case-cell-line",
  back: "--case-back",
  wall: "--case-wall",
  ceiling: "--case-ceiling",
  floor: "--case-floor",
  caseLabel: "--case-label",
  spineReread: "--spine-reread",
  ribbon: "--book-ribbon",
  shade: "--book-shade",
  shareBg: "--color-share-bg",
  shareInk: "--color-share-ink",
  shareHighlight: "--color-share-highlight",
  shareInkSub: "--color-share-ink-sub",
  shareInkMuted: "--color-share-ink-muted",
  fontTitle: "--font-title",
  fontBody: "--font-body",
  fontLogo: "--font-logo",
} as const;

export type ShareTokens = Record<keyof typeof TOKEN_NAMES, string> & {
  /** --spine-1 ~ --spine-6 (index 0 = spine-1) */
  spines: string[];
  /** --spine-1-ink ~ --spine-6-ink: 색 책 위 글자색 */
  spineInks: string[];
};

/** tokens.css 변수를 읽는다. 하나라도 비어 있으면 오류 (색을 지어내지 않는다) */
export function readTokens(el: Element = document.documentElement): ShareTokens {
  const style = getComputedStyle(el);
  const read = (name: string) => {
    const value = style.getPropertyValue(name).trim();
    if (value === "") throw new Error(`디자인 토큰 ${name}을 읽지 못했습니다`);
    return value;
  };
  const entries = Object.entries(TOKEN_NAMES).map(([key, name]) => [key, read(name)]);
  return {
    ...(Object.fromEntries(entries) as Record<keyof typeof TOKEN_NAMES, string>),
    spines: [1, 2, 3, 4, 5, 6].map((n) => read(`--spine-${n}`)),
    spineInks: [1, 2, 3, 4, 5, 6].map((n) => read(`--spine-${n}-ink`)),
  };
}

function family(font: FontRole, t: ShareTokens) {
  return font === "title" ? t.fontTitle : font === "logo" ? t.fontLogo : t.fontBody;
}

/** 글꼴 CSS. 길이 측정과 그리기에 같은 값을 쓴다 */
function fontCss(px: number, t: ShareTokens, font: FontRole, weight: number) {
  // 제목·로고 글꼴(Jua)은 굵기가 하나뿐이다. 700으로 그리면 캔버스가 억지로 굵게 만들어 뭉개진다 (#114)
  return `${font === "body" ? weight : 400} ${px}px ${family(font, t)}`;
}

/**
 * 그릴 글자로 웹폰트를 불러온다. Google Fonts 한글은 unicode-range로 잘게 나뉘어 있어서
 * 실제로 그릴 글자를 넘겨야 그 글자가 든 부분이 받아진다. 실패·시간 초과는 무시한다 (대체 글꼴).
 */
async function loadFonts(data: ShareInput, nickname: string | null, tokens: ShareTokens) {
  if (!("fonts" in document)) return;
  const titles = [...data.months.flatMap((m) => m.books), ...data.someday, ...data.reading].map((b) => b.title ?? "").join("");
  const digits = "0123456789/-…·월권";
  const titleText = `${data.year}${nickname ?? ""}나의 책장이어서언젠가${digits}`;
  const bodyText = `${titles}${digits}올해꽂은책가장많이읽은달독서잉에서나만의 ${SHARE_ATTRIBUTION}`;
  const loads = (async () => {
    await document.fonts.ready;
    await Promise.allSettled([
      document.fonts.load(`400 64px ${tokens.fontTitle}`, titleText),
      document.fonts.load(`800 26px ${tokens.fontBody}`, bodyText),
      document.fonts.load(`500 24px ${tokens.fontBody}`, bodyText),
      document.fonts.load(`40px ${tokens.fontLogo}`, "독서잉"),
    ]);
  })();
  await Promise.race([loads, new Promise((resolve) => setTimeout(resolve, FONT_TIMEOUT_MS))]);
}

function drawText(ctx: CanvasRenderingContext2D, box: TextBox, t: ShareTokens, color: string) {
  ctx.font = fontCss(box.fontPx, t, box.font, box.weight);
  ctx.fillStyle = color;
  ctx.textAlign = box.align;
  ctx.textBaseline = "alphabetic";
  ctx.fillText(box.text, box.x, box.y);
}

function roundRect(ctx: CanvasRenderingContext2D, r: Rect, radii: number[], color: string) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.roundRect(r.x, r.y, r.w, r.h, radii);
  ctx.fill();
}

/** 그림 파일을 불러온다. 실패하면 null (그 그림만 빼고 그린다) */
async function loadImage(url: string): Promise<HTMLImageElement | null> {
  const image = new Image();
  image.src = url;
  try {
    await image.decode();
    return image;
  } catch {
    return null;
  }
}

/**
 * 예스24 책등 이미지를 모두 불러온다 (주소 → 이미지, 저장하지 않는다).
 * 실패·시간 초과·"이미지 준비중" 그림은 결과에서 빠져 색 책으로 그려진다. 한 권 때문에 전체가 실패하지 않는다
 */
async function loadSpines(data: ShareInput): Promise<Map<string, HTMLImageElement>> {
  const books = [...data.months.flatMap((m) => m.books), ...data.someday, ...data.reading];
  const urls = [...new Set(books.flatMap((b) => (b.spineUrl === null ? [] : [b.spineUrl])))];
  const spines = new Map<string, HTMLImageElement>();
  let late = false;
  const loads = Promise.allSettled(
    urls.map(async (url) => {
      const image = new Image();
      image.crossOrigin = "anonymous";
      image.src = url;
      await image.decode();
      // 시간이 지난 뒤 도착한 것은 넣지 않는다 (배치 계산과 그리기가 어긋나지 않게)
      if (!late && !isPlaceholderSpine(image.naturalWidth, image.naturalHeight)) spines.set(url, image);
    }),
  );
  await Promise.race([loads, new Promise((resolve) => setTimeout(resolve, SPINE_TIMEOUT_MS))]);
  late = true;
  return spines;
}

type Images = {
  logo: HTMLImageElement | null;
  decor: Map<DecorKind, HTMLImageElement | null>;
  spines: ReadonlyMap<string, HTMLImageElement>;
};

async function loadImages(pages: SharePage[]): Promise<Omit<Images, "spines">> {
  const kinds = new Set(
    pages.flatMap((p) => [...p.decors.map((d) => d.decor.kind), ...p.shelves.flatMap((s) => (s.keeper ? [s.keeper.kind] : []))]),
  );
  const [logo, ...loaded] = await Promise.all([loadImage(logoMark), ...[...kinds].map((k) => loadImage(decorUrl(k)))]);
  return { logo, decor: new Map([...kinds].map((k, i) => [k, loaded[i]])) };
}

/** "독서" + 강조색 "잉" */
function drawLogoText(ctx: CanvasRenderingContext2D, box: TextBox, t: ShareTokens) {
  const head = box.text.slice(0, -1);
  const tail = box.text.slice(-1);
  drawText(ctx, { ...box, text: head }, t, t.shareInk);
  const w = ctx.measureText(head).width;
  drawText(ctx, { ...box, text: tail, x: box.x + w }, t, t.shareHighlight);
}

function polygon(ctx: CanvasRenderingContext2D, points: [number, number][], color: string) {
  ctx.fillStyle = color;
  ctx.beginPath();
  points.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
  ctx.closePath();
  ctx.fill();
}

/** 책장 한 칸: 안쪽 + 천장·벽·바닥 + 금색 선 (화면의 CaseCell과 같은 모양) */
function drawCell(ctx: CanvasRenderingContext2D, { x, y, w, h }: Rect, d: Depth, t: ShareTokens) {
  const right = x + w;
  const bottom = y + h;
  const [l, r, c, f] = [x + d.left, right - d.right, y + d.top, bottom - d.bottom];
  ctx.fillStyle = t.back;
  ctx.fillRect(x, y, w, h);
  polygon(ctx, [[x, y], [right, y], [r, c], [l, c]], t.ceiling);
  polygon(ctx, [[x, y], [l, c], [l, f], [x, bottom]], t.wall);
  polygon(ctx, [[right, y], [r, c], [r, f], [right, bottom]], t.wall);
  polygon(ctx, [[x, bottom], [l, f], [r, f], [right, bottom]], t.floor);
  ctx.strokeStyle = t.line;
  ctx.lineWidth = 2;
  ctx.strokeRect(x, y, w, h);
}

function drawDecor(ctx: CanvasRenderingContext2D, { kind, rect }: DecorBox, images: Images) {
  const image = images.decor.get(kind);
  if (image) ctx.drawImage(image, rect.x, rect.y, rect.w, rect.h);
}

/** 세워 꽂은 책 (#161): 예스24 책등 이미지, 없으면 화면의 ColorSpine과 같은 색 책 */
function drawBook(ctx: CanvasRenderingContext2D, book: BookBox, t: ShareTokens, images: Images) {
  const { x, y, w, h } = book;
  const spine = book.spineUrl === null ? undefined : images.spines.get(book.spineUrl);
  ctx.save();
  ctx.shadowColor = t.shade;
  ctx.shadowBlur = 8;
  ctx.shadowOffsetX = 5;
  if (spine) ctx.drawImage(spine, x, y, w, h);
  else roundRect(ctx, book, [3], t.spines[book.colorIndex - 1]);
  ctx.restore();

  if (!spine) drawColorSpine(ctx, book, t.spineInks[book.colorIndex - 1], t);
  if (book.reread) {
    ctx.fillStyle = t.spineReread;
    ctx.fillRect(x, y, w, 11);
  }

  if (book.bookmark) {
    const b = book.bookmark;
    polygon(ctx, [[b.x, b.y], [b.x + b.w, b.y], [b.x + b.w, b.y + b.h], [b.x + b.w / 2, b.y + b.h - 10], [b.x, b.y + b.h]], t.ribbon);
  }
}

/** 색 책 위에 아래쪽 출판사 자리와 세로 제목을 그린다 */
function drawColorSpine(ctx: CanvasRenderingContext2D, { x, y, w, h, title }: BookBox, ink: string, t: ShareTokens) {
  const band = h * PUBLISHER;
  ctx.save();
  ctx.fillStyle = ink;
  ctx.globalAlpha = 0.18;
  ctx.fillRect(x, y + h - band, w, band);
  ctx.globalAlpha = 0.85;
  ctx.beginPath();
  ctx.arc(x + w / 2, y + h - band / 2, 6, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  if (!title) return;
  const { fontPx, chars } = title;
  ctx.fillStyle = ink;
  ctx.font = fontCss(fontPx, t, "body", 800);
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  for (const { char, x: cx, y: cy, rotate } of chars) {
    ctx.save();
    ctx.translate(cx, cy);
    if (rotate) ctx.rotate(Math.PI / 2);
    ctx.fillText(char, 0, fontPx * 0.36);
    ctx.restore();
  }
}

/** 한 장을 캔버스에 그린다 */
export function drawSharePage(ctx: CanvasRenderingContext2D, page: SharePage, t: ShareTokens, images: Images) {
  ctx.fillStyle = t.shareBg;
  ctx.fillRect(0, 0, CANVAS_SIZE.width, CANVAS_SIZE.height);

  const { icon } = page.logo;
  if (images.logo) ctx.drawImage(images.logo, icon.x, icon.y, icon.w, icon.h);
  drawLogoText(ctx, page.logo.text, t);
  if (page.pageLabel) drawText(ctx, page.pageLabel, t, t.shareInk);
  if (page.head) {
    drawText(ctx, page.head.year, t, t.shareHighlight);
    for (const line of page.head.owner) drawText(ctx, line, t, t.shareInk);
    for (const stat of page.head.stats) {
      drawText(ctx, stat.label, t, t.shareInkSub);
      drawText(ctx, stat.value, t, t.shareHighlight);
    }
  }

  // 책장 나무 틀 + 금색 선
  roundRect(ctx, page.frame, [10], t.frame);
  ctx.strokeStyle = t.line;
  ctx.lineWidth = 2;
  ctx.strokeRect(page.frame.x + 1, page.frame.y + 1, page.frame.w - 2, page.frame.h - 2);

  // 줄 아래의 긴 선반 (칸 없는 디자인). 달 이름이 그 위에 놓인다
  ctx.fillStyle = t.plank;
  for (const { x, y, w, h } of page.planks) ctx.fillRect(x, y, w, h);

  for (const cell of page.decors) {
    drawCell(ctx, cell.body, cell.depth, t);
    drawDecor(ctx, cell.decor, images);
  }
  for (const shelf of page.shelves) {
    drawCell(ctx, shelf.body, shelf.depth, t);
    if (shelf.keeper) drawDecor(ctx, shelf.keeper, images);
    for (const book of shelf.books) drawBook(ctx, book, t, images);
    drawText(ctx, shelf.label, t, t.caseLabel);
  }

  drawText(ctx, page.footer, t, t.shareInkMuted);
  drawText(ctx, page.attribution, t, t.shareInkMuted);
}

/**
 * 공유 이미지 PNG 파일을 장 순서대로 만든다 (브라우저 메모리에서만).
 * 캔버스 하나를 다시 쓴다: 여러 개를 동시에 두면 휴대폰에서 메모리가 모자랄 수 있다.
 * nickname이 null이면 "나의 2026 책장"으로 그린다.
 */
export async function renderShareImages(data: ShareInput, nickname: string | null): Promise<File[]> {
  const tokens = readTokens();
  const [spines] = await Promise.all([loadSpines(data), loadFonts(data, nickname, tokens)]);

  const canvas = document.createElement("canvas");
  canvas.width = CANVAS_SIZE.width;
  canvas.height = CANVAS_SIZE.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("이 브라우저에서는 이미지를 만들 수 없습니다");
  ctx.imageSmoothingQuality = "high";

  const { pages } = layoutShareImage(
    data,
    (text, px, font, weight) => {
      ctx.font = fontCss(px, tokens, font, weight);
      return ctx.measureText(text).width;
    },
    nickname,
    new Map([...spines].map(([url, image]) => [url, { width: image.naturalWidth, height: image.naturalHeight }])),
  );
  const images = { ...(await loadImages(pages)), spines };
  const files: File[] = [];
  for (const [i, page] of pages.entries()) {
    drawSharePage(ctx, page, tokens, images);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
    if (!blob) throw new Error("이미지를 PNG로 바꾸지 못했습니다");
    files.push(new File([blob], shareFileName(data.year, i + 1, pages.length), { type: "image/png" }));
  }
  return files;
}
