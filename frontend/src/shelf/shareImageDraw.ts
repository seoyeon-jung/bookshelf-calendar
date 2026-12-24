/**
 * 공유 이미지 그리기 (#54, #104). shareImageLayout의 배치 결과를 Canvas 2D로 칠한다.
 * - 색·폰트는 tokens.css 변수를 실행 시점에 getComputedStyle로 읽는다 (하드코딩하지 않는다)
 * - 웹폰트는 document.fonts.ready + 실제로 그릴 글자로 load한 뒤 그린다. 실패하거나 늦으면 대체 글꼴로 그린다
 * - 캔버스 크기는 devicePixelRatio와 상관없이 1080 기준 고정
 * 이미지는 브라우저 메모리에서만 만들고 서버로 보내지 않는다. 도서 제목·닉네임은 로그에 남기지 않는다.
 */
import {
  CANVAS_SIZE,
  SHARE_ATTRIBUTION,
  layoutShareImage,
  shareFileName,
  type BookBox,
  type FontRole,
  type Rect,
  type ShareInput,
  type SharePage,
  type ShelfBox,
  type TextBox,
} from "./shareImageLayout";

/** 웹폰트를 기다리는 최대 시간(ms). 넘으면 대체 글꼴로 그린다 */
const FONT_TIMEOUT_MS = 3000;

const TOKEN_NAMES = {
  ink: "--color-ink",
  wood: "--color-wood",
  woodLight: "--color-wood-light",
  woodDark: "--color-wood-dark",
  woodFrameEdge: "--color-wood-frame-edge",
  shelfInner: "--color-shelf-inner",
  accent: "--color-accent",
  accentSoft: "--color-accent-soft",
  spineReread: "--spine-reread",
  leaf: "--prop-leaf",
  bookmark: "--prop-pink-deep",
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
  /** --spine-1-ink ~ --spine-6-ink: 그 책 색 위 제목 글자색 (#105) */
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
      document.fonts.load(`700 24px ${tokens.fontBody}`, bodyText),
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

/** 로고 아이콘: logo-mark.svg(32×32 viewBox)의 사각형 5개를 같은 비율·토큰 색으로 그린다 */
function drawLogoIcon(ctx: CanvasRenderingContext2D, icon: Rect, t: ShareTokens) {
  const u = icon.w / 32;
  ctx.save();
  ctx.translate(icon.x, icon.y);
  ctx.scale(u, u);
  roundRect(ctx, { x: 3, y: 9, w: 6, h: 19 }, [1.2], t.spines[1]);
  roundRect(ctx, { x: 10.5, y: 5, w: 7, h: 23 }, [1.2], t.accent);
  ctx.fillStyle = t.accentSoft;
  ctx.fillRect(10.5, 8, 7, 1.3);
  // 오른쪽 책: (25, 28)을 축으로 16도 기울임
  ctx.save();
  ctx.translate(25, 28);
  ctx.rotate((16 * Math.PI) / 180);
  roundRect(ctx, { x: -6, y: -19, w: 6, h: 19 }, [1.2], t.spines[4]);
  ctx.restore();
  roundRect(ctx, { x: 1, y: 28, w: 30, h: 2.5 }, [1], t.ink);
  ctx.restore();
}

/** "독서" + 강조색 "잉" */
function drawLogoText(ctx: CanvasRenderingContext2D, box: TextBox, t: ShareTokens) {
  const head = box.text.slice(0, -1);
  const tail = box.text.slice(-1);
  drawText(ctx, { ...box, text: head }, t, t.shareInk);
  const w = ctx.measureText(head).width;
  drawText(ctx, { ...box, text: tail, x: box.x + w }, t, t.shareHighlight);
}

/** 빈 달의 새싹: 줄기 + 잎 두 장. 받침 위에 선다 */
function drawSprout(ctx: CanvasRenderingContext2D, r: Rect, t: ShareTokens) {
  const cx = r.x + r.w / 2;
  ctx.strokeStyle = t.leaf;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(cx, r.y + r.h);
  ctx.lineTo(cx, r.y + 14);
  ctx.stroke();
  ctx.fillStyle = t.leaf;
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.ellipse(cx + side * 9, r.y + 10, 10, 5.5, side * -0.5, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawBook(ctx: CanvasRenderingContext2D, book: BookBox, t: ShareTokens) {
  roundRect(ctx, book, [6], t.spines[book.colorIndex - 1]);
  // 왼쪽 띠: 다시 읽은 책은 금색, 나머지는 책등처럼 살짝 어둡게
  ctx.globalAlpha = book.reread ? 1 : 0.14;
  roundRect(ctx, { x: book.x, y: book.y, w: 10, h: book.h }, [6, 0, 0, 6], book.reread ? t.spineReread : t.ink);
  // 흰 책도 밝은 뒤판과 구분되게 얇은 테두리
  ctx.globalAlpha = 0.2;
  ctx.strokeStyle = t.ink;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(book.x + 0.75, book.y + 0.75, book.w - 1.5, book.h - 1.5, [5]);
  ctx.stroke();
  ctx.globalAlpha = 1;
  if (book.bookmark) {
    ctx.fillStyle = t.bookmark;
    ctx.fillRect(book.bookmark.x, book.bookmark.y, book.bookmark.w, book.bookmark.h);
  }
  if (book.title) drawText(ctx, book.title, t, t.spineInks[book.colorIndex - 1]);
}

function drawShelf(ctx: CanvasRenderingContext2D, shelf: ShelfBox, t: ShareTokens) {
  roundRect(ctx, shelf.body, [6, 6, 0, 0], t.shelfInner);
  for (const book of shelf.books) drawBook(ctx, book, t);
  if (shelf.sprout) drawSprout(ctx, shelf.sprout, t);

  // 받침: 밝은 선반색 → 선반색 세로 그라데이션
  const { board } = shelf;
  const gradient = ctx.createLinearGradient(0, board.y, 0, board.y + board.h);
  gradient.addColorStop(0, t.woodLight);
  gradient.addColorStop(1, t.wood);
  ctx.fillStyle = gradient;
  ctx.fillRect(board.x, board.y, board.w, board.h);

  drawText(ctx, shelf.label, t, t.accent);
  if (shelf.count) drawText(ctx, shelf.count, t, t.shareInkSub);
}

/** 한 장을 캔버스에 그린다 */
export function drawSharePage(ctx: CanvasRenderingContext2D, page: SharePage, t: ShareTokens) {
  ctx.fillStyle = t.shareBg;
  ctx.fillRect(0, 0, CANVAS_SIZE.width, CANVAS_SIZE.height);

  drawLogoIcon(ctx, page.logo.icon, t);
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

  // 책장 틀 + 안쪽 테두리선
  const { frame } = page;
  roundRect(ctx, frame, [24], t.woodDark);
  ctx.strokeStyle = t.woodFrameEdge;
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.roundRect(frame.x + 3, frame.y + 3, frame.w - 6, frame.h - 6, [21]);
  ctx.stroke();

  for (const shelf of page.shelves) drawShelf(ctx, shelf, t);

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
  await loadFonts(data, nickname, tokens);

  const canvas = document.createElement("canvas");
  canvas.width = CANVAS_SIZE.width;
  canvas.height = CANVAS_SIZE.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("이 브라우저에서는 이미지를 만들 수 없습니다");

  const { pages } = layoutShareImage(
    data,
    (text, px, font, weight) => {
      ctx.font = fontCss(px, tokens, font, weight);
      return ctx.measureText(text).width;
    },
    nickname,
  );
  const files: File[] = [];
  for (const [i, page] of pages.entries()) {
    drawSharePage(ctx, page, tokens);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
    if (!blob) throw new Error("이미지를 PNG로 바꾸지 못했습니다");
    files.push(new File([blob], shareFileName(data.year, i + 1, pages.length), { type: "image/png" }));
  }
  return files;
}
