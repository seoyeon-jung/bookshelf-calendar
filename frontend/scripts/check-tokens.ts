/**
 * 디자인 토큰 확인 스크립트 (#105). tokens.css를 직접 읽어 글자 대비(WCAG 4.5:1)와 예전 디자인이 남지 않았는지 본다.
 * 실행: cd frontend && node scripts/check-tokens.ts
 */
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { DECOR_SIZE } from "../src/shelf/decor.ts";
import { DEFAULT_SHELF_THEME, SHELF_THEMES } from "../src/shelf/theme.ts";

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");
const css = read("../src/styles/tokens.css");
const html = read("../index.html");

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  passed++;
  console.log(`ok - ${name}`);
}

/** 서재 디자인마다 바뀌는 변수 묶음 (#146) */
const blocks = new Map([...css.matchAll(/\[data-shelf="(\w+)"\]\s*\{([^}]+)\}/g)].map((m) => [m[1], m[2]]));
const common = css.slice(css.lastIndexOf(":root {"));
let theme: string = DEFAULT_SHELF_THEME;

/** 지금 디자인의 토큰 값. var(--x)로 다른 토큰을 가리키면 따라가고, 투명한 자리는 바탕색이 비친다 */
function token(name: string): string {
  const pattern = new RegExp(`${name}:\\s*([^;]+);`);
  const value = (pattern.exec(blocks.get(theme) ?? "") ?? pattern.exec(common))?.[1].trim();
  assert.ok(value, `${name} 토큰이 없습니다`);
  if (value === "transparent") return token("--color-bg");
  const ref = /^var\((--[\w-]+)\)$/.exec(value);
  return ref ? token(ref[1]) : value;
}

/** 네 디자인 모두에서 확인한다 */
function checkThemes(name: string, fn: () => void) {
  check(name, () => {
    for (const { key } of SHELF_THEMES) {
      theme = key;
      fn();
    }
    theme = DEFAULT_SHELF_THEME;
  });
}

/** WCAG 상대 휘도 */
function luminance(hex: string): number {
  assert.match(hex, /^#[0-9a-f]{6}$/i, `${hex}는 6자리 hex가 아닙니다`);
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(token(a)), luminance(token(b))].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

function assertReadable(text: string, background: string) {
  const ratio = contrast(text, background);
  assert.ok(ratio >= 4.5, `${theme} ${text} / ${background} 대비 ${ratio.toFixed(2)} (4.5 이상이어야 함)`);
}

check("휘도 계산: 흰색 1, 검정 0", () => {
  assert.equal(luminance("#ffffff").toFixed(3), "1.000");
  assert.equal(luminance("#000000"), 0);
});

check("서재 디자인 (#146): 색 묶음 4개가 화면의 목록과 같고, 모두 같은 변수를 정한다", () => {
  assert.deepEqual([...blocks.keys()], SHELF_THEMES.map((t) => t.key));
  assert.match(css, new RegExp(`:root,\\s*\\[data-shelf="${DEFAULT_SHELF_THEME}"\\]`), "고르지 않으면 기본 디자인");
  const names = [...blocks.values()].map((body) => [...body.matchAll(/^\s*(--[\w-]+):/gm)].map((m) => m[1]));
  for (const list of names) assert.deepEqual(list, names[0]);
});

check("책 6색마다 글자색이 읽힌다", () => {
  for (let n = 1; n <= 6; n++) assertReadable(`--spine-${n}-ink`, `--spine-${n}`);
});

checkThemes("카카오 버튼 글자와 시작 화면의 오류 문구가 읽힌다 (#109)", () => {
  assertReadable("--color-kakao-ink", "--color-kakao");
  assertReadable("--color-sunday", "--color-bg");
});

checkThemes("본문·보조·흐린 글자가 바탕, 카드, 선반 뒤판에서 읽힌다", () => {
  for (const text of ["--color-ink", "--color-ink-sub", "--color-ink-muted", "--color-accent", "--color-sunday"]) {
    for (const bg of ["--color-bg", "--color-surface", "--color-shelf-inner"]) assertReadable(text, bg);
  }
});

checkThemes("강조 버튼·배지·완료 글자가 읽힌다", () => {
  assertReadable("--color-on-accent", "--color-accent");
  assertReadable("--color-on-accent", "--color-danger");
  assertReadable("--color-badge-ink", "--color-accent-soft");
  assertReadable("--color-success", "--color-surface");
});

checkThemes("책장 위 글자: 날짜는 칸 안쪽·천장에서, 달 이름은 나무 틀에서, 제목은 종이에서 읽힌다 (#141)", () => {
  for (const bg of ["--case-back", "--case-ceiling", "--case-wall"]) {
    assertReadable("--case-num", bg);
    assertReadable("--case-sunday", bg);
  }
  assertReadable("--case-label", "--case-frame");
  assertReadable("--book-label-ink", "--book-label");
});

check("보라색을 쓰지 않는다: 토큰·아이콘·캐릭터 그림의 모든 색 (#141)", () => {
  const dir = new URL("../src/assets/decor/", import.meta.url);
  const files = readdirSync(dir);
  const images = files.map((f) => readFileSync(new URL(f, dir), "utf8"));
  const all = [css, html, read("../src/assets/logo-mark.svg"), ...images].join("\n");
  for (const hex of new Set(all.match(/#[0-9a-f]{6}\b/gi))) {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
    const [max, min] = [Math.max(r, g, b), Math.min(r, g, b)];
    if (max - min < 30) continue; // 무채색에 가까운 색
    const hue = max === r ? ((g - b) / (max - min) + 6) % 6 : max === g ? (b - r) / (max - min) + 2 : (r - g) / (max - min) + 4;
    assert.ok(hue * 60 < 245 || hue * 60 > 325, `${hex}는 보라 계열입니다`);
  }
  assert.deepEqual(files.sort(), Object.keys(DECOR_SIZE).map((k) => `${k}.svg`).sort(), "그림 파일과 DECOR_SIZE가 같다");
  for (const [kind, { width, height }] of Object.entries(DECOR_SIZE)) {
    assert.match(images[files.indexOf(`${kind}.svg`)], new RegExp(`width="${width}" height="${height}"`), kind);
  }
});

checkThemes("공유 이미지 글자가 배경에서 읽힌다", () => {
  for (const name of ["ink", "highlight", "ink-sub", "ink-muted"]) {
    assertReadable(`--color-share-${name}`, "--color-share-bg");
  }
});

check("폰트: 제목·로고는 Jua(없는 글자는 Gothic A1), 본문은 Gothic A1, 예전 폰트는 받지 않는다 (#114)", () => {
  for (const name of ["--font-logo", "--font-title"]) assert.match(token(name), /^"Jua", "Gothic A1"/);
  assert.match(token("--font-body"), /^"Gothic A1"/);
  assert.match(html, /family=Gothic\+A1:wght@/);
  assert.match(html, /family=Jua&/);
  assert.doesNotMatch(css + html, /Gowun|Pretendard/i);
});

check("책 제목에는 Jua를 쓰지 않는다 (한글 2,367자만 있어 드문 글자가 빠진다, #114)", () => {
  for (const file of ["components/BookCard.module.css", "components/library/LibrarySpine.module.css"]) {
    assert.doesNotMatch(read(`../src/${file}`), /--font-title/, file);
  }
});

check("브라우저 상단 색이 바탕색과 같다", () => {
  assert.equal(/name="theme-color" content="([^"]+)"/.exec(html)?.[1], token("--color-bg"));
});

console.log(`\n${passed}개 통과`);
