/**
 * 공유 이미지 그리기 (#54, #66 새 디자인). shareImageLayout의 배치 결과를 Canvas 2D로 칠한다.
 * - 색·폰트는 tokens.css 변수를 실행 시점에 getComputedStyle로 읽는다 (하드코딩하지 않는다)
 * - 웹폰트는 document.fonts.ready + 실제로 그릴 글자로 load한 뒤 그린다. 실패하거나 늦으면 대체 글꼴로 그린다
 * - 캔버스 크기는 devicePixelRatio와 상관없이 1080 기준 고정
 * 이미지는 브라우저 메모리에서만 만들고 서버로 보내지 않는다. 도서 제목·닉네임은 로그에 남기지 않는다.
 */
import {
  CANVAS_SIZE,
  SHARE_ATTRIBUTION,
  TITLE_PAD,
  layoutShareImage,
  shareFileName,
  type FontRole,
  type Rect,
  type ShareInput,
  type ShareLayout,
  type ShareRatio,
  type ShelfBox,
  type TextBox,
} from "./shareImageLayout";

/** 웹폰트를 기다리는 최대 시간(ms). 넘으면 대체 글꼴로 그린다 */
const FONT_TIMEOUT_MS = 3000;

const TOKEN_NAMES = {
  ink: "--color-ink",
  inkSub: "--color-ink-sub",
  surface: "--color-surface",
  wood: "--color-wood",
  woodLight: "--color-wood-light",
  woodDark: "--color-wood-dark",
  woodFrameEdge: "--color-wood-frame-edge",
  shelfInner: "--color-shelf-inner",
  accent: "--color-accent",
  accentSoft: "--color-accent-soft",
  spineReread: "--spine-reread",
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
  /** 공유 이미지 화분 잎 */
  leaf: string;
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
    leaf: read("--prop-leaf"),
  };
}

function family(font: FontRole, t: ShareTokens) {
  return font === "title" ? t.fontTitle : font === "logo" ? t.fontLogo : t.fontBody;
}

/** 글꼴 CSS. 길이 측정과 그리기에 같은 값을 쓴다. 기본값은 책등 세로 제목 글꼴(body 500) */
function fontCss(px: number, t: ShareTokens, font: FontRole = "body", weight = 500) {
  // 제목·로고 글꼴(Jua)은 굵기가 하나뿐이다. 700으로 그리면 캔버스가 억지로 굵게 만들어 뭉개진다 (#114)
  return `${font === "body" ? weight : 400} ${px}px ${family(font, t)}`;
}

/**
 * 그릴 글자로 웹폰트를 불러온다. Google Fonts 한글은 unicode-range로 잘게 나뉘어 있어서
 * 실제로 그릴 글자를 넘겨야 그 글자가 든 부분이 받아진다. 실패·시간 초과는 무시한다 (대체 글꼴).
 */
async function loadFonts(data: ShareInput, nickname: string | null, tokens: ShareTokens) {
  if (!("fonts" in document)) return;
  const titles = data.months
    .flatMap((m) => m.books)
    .map((b) => b.title ?? "")
    .join("");
  const digits = "0123456789+-…·월권";
  const titleText = `${data.year}${nickname ?? ""}나의책장${digits}`;
  const bodyText = `${titles}${digits}올해꽂은책가장많이읽은달다시독서잉에서나만의 ${SHARE_ATTRIBUTION}`;
  const loads = (async () => {
    await document.fonts.ready;
    await Promise.allSettled([
      document.fonts.load(`400 64px ${tokens.fontTitle}`, titleText),
      document.fonts.load(`700 24px ${tokens.fontBody}`, bodyText),
      document.fonts.load(`500 24px ${tokens.fontBody}`, bodyText),
      document.fonts.load(`400 24px ${tokens.fontBody}`, bodyText),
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

function drawProp(ctx: CanvasRenderingContext2D, prop: NonNullable<ShelfBox["prop"]>, s: number, t: ShareTokens) {
  const { x, y, w, h } = prop.box;
  const floor = y + h;
  switch (prop.kind) {
    case "plant": {
      // 잎 두 장 + 화분
      ctx.fillStyle = t.leaf;
      ctx.beginPath();
      ctx.ellipse(x + 5 * s, floor - 16 * s - 11 * s, 6 * s, 11 * s, (-22 * Math.PI) / 180, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(x + 15 * s, floor - 16 * s - 14 * s, 6 * s, 14 * s, (18 * Math.PI) / 180, 0, Math.PI * 2);
      ctx.fill();
      roundRect(ctx, { x, y: floor - 16 * s, w, h: 16 * s }, [2 * s, 2 * s, 6 * s, 6 * s], t.woodLight);
      break;
    }
    case "bookend": {
      roundRect(ctx, { x, y: floor - 34 * s, w: 6 * s, h: 34 * s }, [2 * s, 2 * s, 0, 0], t.woodDark);
      roundRect(ctx, { x, y: floor - 4 * s, w: 22 * s, h: 4 * s }, [0, 2 * s, 0, 0], t.woodDark);
      break;
    }
    case "frame": {
      // 오른쪽 아래를 축으로 살짝 기울인 액자 + 안쪽 해
      const fw = 28 * s;
      const fh = 34 * s;
      ctx.save();
      ctx.translate(x + w, floor);
      ctx.rotate((-4 * Math.PI) / 180);
      roundRect(ctx, { x: -fw, y: -fh, w: fw, h: fh }, [2 * s], t.wood);
      roundRect(ctx, { x: -fw + 3 * s, y: -fh + 3 * s, w: fw - 6 * s, h: fh - 6 * s }, [1 * s], t.accentSoft);
      ctx.fillStyle = t.accent;
      ctx.beginPath();
      ctx.arc(-fw + 3 * s + 11.5 * s, -fh + 3 * s + 11.5 * s, 4.5 * s, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      break;
    }
  }
}

function drawShelf(ctx: CanvasRenderingContext2D, shelf: ShelfBox, layout: ShareLayout, t: ShareTokens) {
  const s = layout.scale;
  const r = layout.panelRadius;
  // 밝은 뒤판 (위 모서리만 둥글게)
  roundRect(ctx, shelf.body, [r, r, 0, 0], t.shelfInner);

  for (const sp of shelf.spines) {
    const color = t.spines[sp.colorIndex - 1];
    roundRect(ctx, sp, [2 * s, 2 * s, 1 * s, 1 * s], color);
    // 오른쪽 그림자 (책등끼리 구분)
    ctx.globalAlpha = 0.2;
    // 흰 책도 밝은 뒤판과 구분되게 얇은 테두리
    ctx.strokeStyle = t.ink;
    ctx.lineWidth = 1;
    ctx.strokeRect(sp.x + 0.5, sp.y + 0.5, sp.w - 1, sp.h - 1);
    ctx.fillStyle = t.ink;
    ctx.fillRect(sp.x + sp.w - Math.min(2 * s, sp.w / 3), sp.y, Math.min(2 * s, sp.w / 3), sp.h);
    ctx.globalAlpha = 1;
    if (sp.reread) {
      ctx.fillStyle = t.spineReread;
      ctx.fillRect(sp.x, sp.y, sp.w, 3 * s);
    }
    if (sp.title !== null) {
      // 90도 회전: 위에서 아래로 읽는 세로 제목. 글자색은 책 색마다 정한 토큰
      ctx.save();
      ctx.translate(sp.x + sp.w / 2, sp.y + TITLE_PAD);
      ctx.rotate(Math.PI / 2);
      ctx.font = fontCss(sp.fontPx, t);
      ctx.fillStyle = t.spineInks[sp.colorIndex - 1];
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillText(sp.title, 0, 0);
      ctx.restore();
    }
  }

  if (shelf.more) {
    ctx.font = fontCss(shelf.more.fontPx, t);
    ctx.fillStyle = t.inkSub;
    ctx.textAlign = "center";
    ctx.textBaseline = "alphabetic";
    ctx.fillText(shelf.more.text, shelf.more.x + shelf.more.w / 2, shelf.more.y);
  }

  for (const b of shelf.lying) {
    // 두께가 충분하면 위아래 1px씩 비워 권마다 구분한다
    const inset = b.h >= 3 ? 0.5 : 0;
    roundRect(ctx, { x: b.x, y: b.y + inset, w: b.w, h: b.h - 2 * inset }, [1 * s], t.spines[b.colorIndex - 1]);
  }

  if (shelf.prop) drawProp(ctx, shelf.prop, s, t);

  // 받침: 밝은 선반색 → 선반색 세로 그라데이션
  const { board } = shelf;
  const gradient = ctx.createLinearGradient(0, board.y, 0, board.y + board.h);
  gradient.addColorStop(0, t.woodLight);
  gradient.addColorStop(1, t.wood);
  ctx.fillStyle = gradient;
  ctx.fillRect(board.x, board.y, board.w, board.h);

  drawText(ctx, shelf.label, t, t.accent);
}

/** 배치 결과를 캔버스에 그린다 */
export function drawShareImage(ctx: CanvasRenderingContext2D, layout: ShareLayout, t: ShareTokens) {
  ctx.fillStyle = t.shareBg;
  ctx.fillRect(0, 0, layout.width, layout.height);

  drawLogoIcon(ctx, layout.logo.icon, t);
  drawLogoText(ctx, layout.logo.text, t);
  drawText(ctx, layout.year, t, t.shareHighlight);
  for (const line of layout.owner) drawText(ctx, line, t, t.shareInk);

  // 나무 틀 + 안쪽 테두리선
  const { frame } = layout;
  roundRect(ctx, frame, [frame.radius], t.woodDark);
  const half = frame.edge / 2;
  ctx.strokeStyle = t.woodFrameEdge;
  ctx.lineWidth = frame.edge;
  ctx.beginPath();
  ctx.roundRect(frame.x + half, frame.y + half, frame.w - frame.edge, frame.h - frame.edge, [frame.radius - half]);
  ctx.stroke();

  for (const shelf of layout.shelves) drawShelf(ctx, shelf, layout, t);

  for (const stat of layout.stats) {
    drawText(ctx, stat.value, t, t.shareHighlight);
    drawText(ctx, stat.label, t, t.shareInkSub);
  }

  drawText(ctx, layout.footer, t, t.shareInkMuted);
  drawText(ctx, layout.attribution, t, t.shareInkMuted);
}

/**
 * 공유 이미지 PNG 파일을 만든다 (브라우저 메모리에서만).
 * 화면에 붙이지 않은 canvas를 1080 기준으로 만들고 devicePixelRatio는 곱하지 않는다.
 * nickname이 null이면 "나의 2026 책장"으로 그린다.
 */
export async function renderShareImage(data: ShareInput, ratio: ShareRatio, nickname: string | null): Promise<File> {
  const tokens = readTokens();
  await loadFonts(data, nickname, tokens);

  const canvas = document.createElement("canvas");
  canvas.width = CANVAS_SIZE[ratio].width;
  canvas.height = CANVAS_SIZE[ratio].height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("이 브라우저에서는 이미지를 만들 수 없습니다");

  const measure = (text: string, px: number, font?: FontRole, weight?: number) => {
    ctx.font = fontCss(px, tokens, font, weight);
    return ctx.measureText(text).width;
  };
  drawShareImage(ctx, layoutShareImage(data, ratio, measure, nickname), tokens);

  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
  if (!blob) throw new Error("이미지를 PNG로 바꾸지 못했습니다");
  return new File([blob], shareFileName(data.year, ratio), { type: "image/png" });
}
