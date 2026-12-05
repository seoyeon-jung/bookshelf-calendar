/**
 * 공유 이미지 배치 계산 확인 스크립트 (#54, 테스트 도구 없이 Node 내장 assert만 사용)
 * 실행: cd frontend && node scripts/check-share-image.ts
 * canvas 없이 배치(좌표·크기)만 검사한다. 글자 폭은 "글자 수 × 글자 크기"인 가짜 측정 함수로 잰다.
 * 실패하면 assert 에러로 종료 코드 1이 된다. 도서 제목은 출력하지 않는다 (가짜 제목만 쓴다).
 */
import assert from "node:assert/strict";
import {
  CANVAS_SIZE,
  fitVerticalTitle,
  layoutShareImage,
  shareFileName,
  spineColorIndex,
  spineTitleFont,
  type Rect,
  type ShareInput,
  type ShareLayout,
  type ShareRatio,
  type ShelfBox,
} from "../src/shelf/shareImageLayout.ts";
import { YEAR_SPINE_MIN_WIDTH, propKind } from "../src/shelf/yearShelf.ts";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  passed++;
  console.log(`ok - ${name}`);
}

/** 가짜 측정: 글자(코드 포인트) 하나 = 글자 크기 */
const measure = (text: string, fontPx: number) => Array.from(text).length * fontPx;

const RATIOS: ShareRatio[] = ["9x16", "1x1"];
const LONG_TITLE = "아주아주아주긴가짜제목입니다아주아주아주긴가짜제목입니다";

let seq = 0;
function book(month: number, title: string | null = "가짜 제목", heightLevel: 1 | 2 | 3 | 4 = 3) {
  seq++;
  return {
    userBookId: seq,
    cycleNo: 1,
    title,
    color: `spine-${(seq % 6) + 1}`,
    heightLevel,
    finishedAt: `2026-${String(month).padStart(2, "0")}-01`,
    finishedPrecision: "MONTH" as const,
    bookInfoUnavailableReason: null,
    detailUrl: null,
  };
}

function reading(n: number) {
  return Array.from({ length: n }, (_, i) => {
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { finishedAt, finishedPrecision, ...rest } = book(12, "읽는 중", ((i % 4) + 1) as 1 | 2 | 3 | 4);
    return rest;
  });
}

function input(opts: {
  perMonth?: (month: number) => number;
  someday?: number;
  reading?: number;
  title?: string | null;
}): ShareInput {
  const perMonth = opts.perMonth ?? (() => 0);
  const months = Array.from({ length: 12 }, (_, i) => ({
    month: i + 1,
    books: Array.from({ length: perMonth(i + 1) }, () => book(i + 1, opts.title === undefined ? "가짜 제목" : opts.title)),
  }));
  const someday = Array.from({ length: opts.someday ?? 0 }, () => book(1, "가짜 제목"));
  const total = months.reduce((s, m) => s + m.books.length, 0) + someday.length;
  return {
    year: 2026,
    months,
    someday,
    reading: reading(opts.reading ?? 0),
    summary: { totalFinished: total, mostReadMonths: [], mostReadCount: 0, rereadBooks: 0 },
    attribution: { text: "도서 정보 제공: 예스24", url: "https://www.yes24.com" },
  };
}

const right = (r: Rect) => r.x + r.w;
const bottom = (r: Rect) => r.y + r.h;
const inside = (inner: Rect, outer: Rect) =>
  inner.x >= outer.x - 1e-6 && inner.y >= outer.y - 1e-6 && right(inner) <= right(outer) + 1e-6 && bottom(inner) <= bottom(outer) + 1e-6;
const overlaps = (a: Rect, b: Rect) => a.x < right(b) && b.x < right(a) && a.y < bottom(b) && b.y < bottom(a);

/** 워터마크·출처 글자 윗선 중 더 위쪽 */
const footerTop = (l: ShareLayout) => Math.min(l.watermark.y - l.watermark.fontPx, l.attribution.y - l.attribution.fontPx);

/** 선반 한 칸에서 책등·"+N"·눕힌 책이 책등 영역 안에 있고 서로 겹치지 않는지 */
function assertShelfFits(s: ShelfBox, label: string) {
  for (const sp of s.spines) {
    assert.ok(inside(sp, s.area), `${label}: 책등이 책등 영역 밖`);
    assert.ok(Math.abs(bottom(sp) - bottom(s.area)) < 1e-6, `${label}: 책등이 선반 바닥에 서지 않음`);
  }
  for (let i = 1; i < s.spines.length; i++) {
    assert.ok(s.spines[i].x >= right(s.spines[i - 1]) - 1e-6, `${label}: 책등끼리 겹침`);
  }
  let end = s.spines.length > 0 ? right(s.spines[s.spines.length - 1]) : s.area.x;
  if (s.more) {
    assert.ok(s.more.x >= end - 1e-6, `${label}: "+N"이 책등과 겹침`);
    assert.ok(s.more.x + s.more.w <= right(s.area) + 1e-6, `${label}: "+N"이 선반 너비를 넘음`);
    end = s.more.x + s.more.w;
  }
  for (const b of s.lying) {
    assert.ok(inside(b, s.area), `${label}: 눕힌 책이 책등 영역 밖`);
    assert.ok(b.x >= end - 1e-6, `${label}: 눕힌 책이 책등과 겹침`);
  }
}

check("비율별 캔버스 크기: 9:16 = 1080×1920, 1:1 = 1080×1080", () => {
  assert.deepEqual(CANVAS_SIZE["9x16"], { width: 1080, height: 1920 });
  assert.deepEqual(CANVAS_SIZE["1x1"], { width: 1080, height: 1080 });
  for (const ratio of RATIOS) {
    const l = layoutShareImage(input({ perMonth: () => 1 }), ratio, measure);
    assert.equal(l.width, CANVAS_SIZE[ratio].width);
    assert.equal(l.height, CANVAS_SIZE[ratio].height);
  }
});

check("선반 13칸(1~12월 + 달 모름)이 캔버스 안에, 서로 겹치지 않고, 제목 아래·워터마크 위에 들어감", () => {
  for (const ratio of RATIOS) {
    const l = layoutShareImage(input({ perMonth: () => 1, someday: 1 }), ratio, measure);
    const canvas = { x: 0, y: 0, w: l.width, h: l.height };
    assert.equal(l.shelves.length, 13, ratio);
    assert.deepEqual(
      l.shelves.map((s) => s.key),
      [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, "someday"],
    );
    const top = Math.max(l.title.y, l.summary ? l.summary.y : 0);
    for (const s of l.shelves) {
      assert.ok(inside(s.row, canvas), `${ratio} ${s.key}: 캔버스 밖`);
      assert.ok(inside(s.area, s.row) && inside(s.board, s.row), `${ratio} ${s.key}: 선반 구성이 칸 밖`);
      assert.ok(s.row.y >= top, `${ratio} ${s.key}: 요약과 겹침`);
      assert.ok(bottom(s.row) <= footerTop(l), `${ratio} ${s.key}: 워터마크와 겹침`);
    }
    for (let i = 0; i < l.shelves.length; i++) {
      for (let j = i + 1; j < l.shelves.length; j++) {
        assert.ok(!overlaps(l.shelves[i].row, l.shelves[j].row), `${ratio}: ${l.shelves[i].key}·${l.shelves[j].key} 겹침`);
      }
    }
    assert.equal(l.shelves[12].label, null, "달 모름 선반은 이름이 없다");
    assert.equal(l.shelves[0].label?.text, "1월");
  }
});

check("1:1은 1~6월 왼쪽 열, 7~12월 오른쪽 열, 달 모름은 맨 아래 전체 너비", () => {
  const l = layoutShareImage(input({ perMonth: () => 1, someday: 1 }), "1x1", measure);
  const [jan, jul, some] = [l.shelves[0], l.shelves[6], l.shelves[12]];
  assert.ok(right(jan.row) <= jul.row.x, "7월이 1월 오른쪽");
  assert.equal(jan.row.y, jul.row.y, "1월과 7월은 같은 줄");
  assert.ok(some.row.y >= bottom(l.shelves[5].row) && some.row.y >= bottom(l.shelves[11].row), "달 모름은 맨 아래");
  assert.ok(some.area.w > jan.area.w * 1.5, "달 모름은 전체 너비");
});

check("달 모름 책이 없으면 그 선반은 생략 (12칸)", () => {
  for (const ratio of RATIOS) {
    const l = layoutShareImage(input({ perMonth: () => 1 }), ratio, measure);
    assert.equal(l.shelves.length, 12, ratio);
    assert.ok(!l.shelves.some((s) => s.key === "someday"));
  }
});

check("책 1·10·50·200권: 책등이 선반 너비를 넘지 않음 (12월은 눕힌 책 10권 포함, 달 모름 포함)", () => {
  for (const ratio of RATIOS) {
    for (const n of [1, 10, 50, 200]) {
      const l = layoutShareImage(input({ perMonth: (m) => (m === 3 || m === 12 ? n : 0), someday: n, reading: 10 }), ratio, measure);
      for (const key of [3, 12, "someday"] as const) {
        const s = l.shelves.find((x) => x.key === key)!;
        const label = `${ratio} ${n}권 ${key}`;
        assertShelfFits(s, label);
        assert.equal(s.spines.length + (s.more ? Number(s.more.text.slice(1)) : 0), n, `${label}: 권수가 맞지 않음`);
        for (const sp of s.spines) {
          assert.ok(sp.w >= YEAR_SPINE_MIN_WIDTH * l.scale - 1e-6, `${label}: 최소 두께보다 얇음`);
        }
      }
    }
  }
});

check("책이 많아 다 못 꽂으면 \"+N\" (화면 fitSpines와 같은 규칙)", () => {
  const l = layoutShareImage(input({ perMonth: (m) => (m === 3 ? 200 : 0) }), "9x16", measure);
  const march = l.shelves[2];
  assert.ok(march.more !== null, "200권이면 +N");
  assert.equal(march.more!.text, `+${200 - march.spines.length}`);
  const few = layoutShareImage(input({ perMonth: (m) => (m === 3 ? 2 : 0) }), "9x16", measure).shelves[2];
  assert.equal(few.more, null);
  assert.equal(few.spines.length, 2);
});

check("지금 읽는 책 10권은 12월 선반 끝에만 눕혀짐", () => {
  for (const ratio of RATIOS) {
    const l = layoutShareImage(input({ perMonth: (m) => (m === 12 ? 1 : 0), reading: 10 }), ratio, measure);
    const dec = l.shelves[11];
    assert.equal(dec.key, 12);
    assert.equal(dec.lying.length, 10, ratio);
    for (const b of dec.lying) assert.ok(inside(b, dec.area), `${ratio}: 눕힌 책이 영역 밖`);
    const maxRight = Math.max(...dec.lying.map(right));
    assert.ok(maxRight > dec.area.x + dec.area.w / 2, "눕힌 책은 선반 끝(오른쪽)");
    assert.ok(l.shelves.filter((s) => s.key !== 12).every((s) => s.lying.length === 0));
  }
});

check("빈 선반 소품: 책이 없는 달만, 달 번호 규칙대로, 책등 영역 안", () => {
  for (const ratio of RATIOS) {
    const l = layoutShareImage(input({ perMonth: (m) => (m === 3 ? 1 : 0), someday: 1, reading: 1 }), ratio, measure);
    for (const s of l.shelves) {
      if (s.key === 3 || s.key === 12 || s.key === "someday") {
        assert.equal(s.prop, null, `${ratio} ${s.key}: 책이 있으면 소품 없음`);
      } else {
        assert.ok(s.prop, `${ratio} ${s.key}: 소품 없음`);
        assert.equal(s.prop.kind, propKind(s.key as number));
        assert.ok(inside(s.prop.box, s.area), `${ratio} ${s.key}: 소품이 영역 밖`);
      }
    }
  }
});

check("세로 제목 자르기: 긴 제목은 말줄임, 측정 길이가 최대 길이 이하", () => {
  const out = fitVerticalTitle(LONG_TITLE, 100, 14, measure);
  assert.ok(out !== null);
  assert.ok(out.endsWith("…"));
  assert.ok(measure(out, 14) <= 100);
  assert.ok(LONG_TITLE.startsWith(out.slice(0, -1)));
});

check("세로 제목 자르기: 들어가는 제목은 그대로, 제목 없음·빈 문자열은 null", () => {
  assert.equal(fitVerticalTitle("짧은 책", 100, 14, measure), "짧은 책");
  assert.equal(fitVerticalTitle(null, 100, 14, measure), null);
  assert.equal(fitVerticalTitle("", 100, 14, measure), null);
  assert.equal(fitVerticalTitle("   ", 100, 14, measure), null);
});

check("세로 제목 자르기: 한 글자 + 말줄임도 안 들어가면 null, 서로게이트 쌍은 쪼개지 않음", () => {
  assert.equal(fitVerticalTitle(LONG_TITLE, 27, 14, measure), null);
  assert.equal(fitVerticalTitle(LONG_TITLE, 28, 14, measure), "아…");
  assert.equal(fitVerticalTitle("😀😀😀😀😀", 42, 14, measure), "😀😀…");
});

check("세로 제목 글자 크기: 책등이 가늘면(14px 미만) 생략, 최대 18px", () => {
  assert.equal(spineTitleFont(6.4), null);
  assert.equal(spineTitleFont(13.9), null);
  assert.ok((spineTitleFont(21) ?? 0) >= 10);
  assert.equal(spineTitleFont(40), 18);
});

check("배치: 제목 없는 책은 색만, 가는 책등은 제목 생략, 긴 제목은 책등 높이 안에서 말줄임", () => {
  for (const ratio of RATIOS) {
    const none = layoutShareImage(input({ perMonth: (m) => (m === 3 ? 1 : 0), title: null }), ratio, measure);
    assert.equal(none.shelves[2].spines[0].title, null);

    const many = layoutShareImage(input({ perMonth: (m) => (m === 3 ? 200 : 0) }), ratio, measure);
    assert.ok(many.shelves[2].spines.every((s) => s.title === null), `${ratio}: 가는 책등에 제목`);

    const long = layoutShareImage(input({ perMonth: (m) => (m === 3 ? 1 : 0), title: LONG_TITLE }), ratio, measure);
    const sp = long.shelves[2].spines[0];
    assert.ok(sp.title !== null && sp.title.endsWith("…"), `${ratio}: 긴 제목 말줄임`);
    assert.ok(measure(sp.title, sp.fontPx) <= sp.h, `${ratio}: 제목이 책등보다 김`);
  }
});

check("제목·요약·워터마크·출처 문구 (사용자 1: 3월 2권 + 달 모름 1권 = 총 3권)", () => {
  const data = input({ perMonth: (m) => (m === 3 ? 2 : 0), someday: 1, reading: 10 });
  data.summary = { totalFinished: 3, mostReadMonths: [3], mostReadCount: 2, rereadBooks: 0 };
  for (const ratio of RATIOS) {
    const l = layoutShareImage(data, ratio, measure);
    assert.equal(l.title.text, "나의 2026 책장");
    assert.equal(l.summary?.text, "총 3권 · 가장 많이 읽은 달 3월");
    assert.equal(l.watermark.text, "독서잉");
    assert.equal(l.attribution.text, "도서 정보 제공: 예스24");
    assert.equal(l.shelves[2].spines.length, 2);
    assert.equal(l.shelves.find((s) => s.key === "someday")?.spines.length, 1);
    assert.equal(l.shelves[11].lying.length, 10);
  }
  data.summary = { totalFinished: 1, mostReadMonths: [], mostReadCount: 0, rereadBooks: 0 };
  assert.equal(layoutShareImage(data, "9x16", measure).summary?.text, "총 1권");
});

check("책등 색 키 → 토큰 번호 (모르는 값은 1)", () => {
  assert.equal(spineColorIndex("spine-3"), 3);
  assert.equal(spineColorIndex("spine-6"), 6);
  assert.equal(spineColorIndex("spine-9"), 1);
  assert.equal(spineColorIndex("#ff0000"), 1);
});

check("파일 이름", () => {
  assert.equal(shareFileName(2026, "9x16"), "독서잉-2026-책장-9x16.png");
  assert.equal(shareFileName(2026, "1x1"), "독서잉-2026-책장-1x1.png");
});

console.log(`\n${passed}개 통과`);
