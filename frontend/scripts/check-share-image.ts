/**
 * 공유 이미지 배치 계산 확인 스크립트 (#54, #66 새 디자인: 두 열·닉네임·숫자 3개. 테스트 도구 없이 Node 내장 assert만 사용)
 * 실행: cd frontend && node scripts/check-share-image.ts
 * canvas 없이 배치(좌표·크기)만 검사한다. 글자 폭은 "글자 수 × 글자 크기"인 가짜 측정 함수로 잰다.
 * 실패하면 assert 에러로 종료 코드 1이 된다. 도서 제목은 출력하지 않는다 (가짜 제목만 쓴다).
 */
import assert from "node:assert/strict";
import {
  CANVAS_SIZE,
  fitOwnerLine,
  fitStatValue,
  fitVerticalTitle,
  layoutShareImage,
  shareFileName,
  shareStats,
  spineColorIndex,
  spineTitleFont,
  textBounds,
  type Rect,
  type ShareInput,
  type ShareLayout,
  type ShareRatio,
  type ShelfBox,
  type TextBox,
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

/** 글자 상자 (가짜 측정 기준) */
const tb = (box: TextBox) => textBounds(box, measure);
/** 머리말(로고·2026·닉네임 두 줄) 아래선 */
const headingBottom = (l: ShareLayout) =>
  Math.max(bottom(l.logo.icon), ...[l.logo.text, l.year, ...l.owner].map((b) => bottom(tb(b))));
const statBoxes = (l: ShareLayout) => l.stats.flatMap((s) => [tb(s.value), tb(s.label)]);
/** 숫자 3개 윗선·아래선 */
const statsTop = (l: ShareLayout) => Math.min(...statBoxes(l).map((r) => r.y));
const statsBottom = (l: ShareLayout) => Math.max(...statBoxes(l).map(bottom));
/** 하단 문구·출처 글자 윗선 중 더 위쪽 */
const footerTop = (l: ShareLayout) => Math.min(tb(l.footer).y, tb(l.attribution).y);
const NICK_50 = "가나다라마바사아자차".repeat(5);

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

check("선반 12칸(1~12월)이 나무 틀 안에, 서로 겹치지 않고, 머리말 아래·숫자 위에 들어감 (달 모름 책이 있어도 12칸)", () => {
  for (const ratio of RATIOS) {
    const l = layoutShareImage(input({ perMonth: () => 1, someday: 1 }), ratio, measure);
    const canvas = { x: 0, y: 0, w: l.width, h: l.height };
    assert.equal(l.shelves.length, 12, ratio);
    assert.deepEqual(
      l.shelves.map((s) => s.key),
      [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
    );
    assert.ok(inside(l.frame, canvas), `${ratio}: 나무 틀이 캔버스 밖`);
    assert.ok(l.frame.y >= headingBottom(l), `${ratio}: 나무 틀이 머리말과 겹침`);
    assert.ok(bottom(l.frame) <= statsTop(l), `${ratio}: 나무 틀이 숫자와 겹침`);
    for (const s of l.shelves) {
      assert.ok(inside(s.row, canvas), `${ratio} ${s.key}: 캔버스 밖`);
      assert.ok(inside(s.row, l.frame), `${ratio} ${s.key}: 나무 틀 밖`);
      assert.ok(
        inside(s.area, s.row) && inside(s.board, s.row) && inside(s.body, s.row),
        `${ratio} ${s.key}: 선반 구성이 칸 밖`,
      );
      assert.ok(s.row.y >= headingBottom(l), `${ratio} ${s.key}: 머리말과 겹침`);
      assert.ok(bottom(s.row) <= statsTop(l), `${ratio} ${s.key}: 숫자와 겹침`);
    }
    for (let i = 0; i < l.shelves.length; i++) {
      for (let j = i + 1; j < l.shelves.length; j++) {
        assert.ok(!overlaps(l.shelves[i].row, l.shelves[j].row), `${ratio}: ${l.shelves[i].key}·${l.shelves[j].key} 겹침`);
      }
    }
    assert.equal(l.shelves[0].label?.text, "1월");
    assert.equal(l.shelves[11].label?.text, "12월");
  }
});

check("9:16·1:1 모두 1~6월 왼쪽 열, 7~12월 오른쪽 열, 달 모름 선반 없음", () => {
  for (const ratio of RATIOS) {
    const l = layoutShareImage(input({ perMonth: () => 1, someday: 1 }), ratio, measure);
    const [jan, jul] = [l.shelves[0], l.shelves[6]];
    assert.ok(right(jan.row) <= jul.row.x, `${ratio}: 7월이 1월 오른쪽`);
    assert.equal(jan.row.y, jul.row.y, `${ratio}: 1월과 7월은 같은 줄`);
    assert.equal(l.shelves.length, 12, ratio);
    assert.ok(!l.shelves.some((s) => (s.key as unknown) === "someday"), `${ratio}: 달 모름 선반이 있음`);
  }
});

check("달 모름 책이 없으면 그 선반은 생략 (12칸)", () => {
  for (const ratio of RATIOS) {
    const l = layoutShareImage(input({ perMonth: () => 1 }), ratio, measure);
    assert.equal(l.shelves.length, 12, ratio);
    assert.ok(!l.shelves.some((s) => s.key === "someday"));
  }
});

check("책 1·10·50·200권: 책등이 선반 너비를 넘지 않음 (12월은 눕힌 책 10권 포함, 달 모름 책은 선반에 없음)", () => {
  for (const ratio of RATIOS) {
    for (const n of [1, 10, 50, 200]) {
      const l = layoutShareImage(input({ perMonth: (m) => (m === 3 || m === 12 ? n : 0), someday: n, reading: 10 }), ratio, measure);
      for (const key of [3, 12] as const) {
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

check("지난 해 책장(#119): 올해라고 쓰지 않는다", () => {
  const l = layoutShareImage({ ...input({ perMonth: () => 1 }), pastYear: true }, RATIOS[0], measure);
  assert.equal(l.stats[0].label.text, "꽂은 책");
});

check("제목·숫자·로고·하단 문구 (사용자 1: 3월 2권 + 달 모름 1권 = 총 3권)", () => {
  const data = input({ perMonth: (m) => (m === 3 ? 2 : 0), someday: 1, reading: 10 });
  data.summary = { totalFinished: 3, mostReadMonths: [3], mostReadCount: 2, rereadBooks: 0 };
  for (const ratio of RATIOS) {
    const l = layoutShareImage(data, ratio, measure);
    assert.equal(l.titleText, "나의 2026 책장");
    assert.equal(l.year.text, "2026");
    assert.deepEqual(l.owner.map((t) => t.text), ["나의", "책장"]);
    assert.deepEqual(l.stats.map((s) => s.value.text), ["3권", "3월", "0권"]);
    assert.deepEqual(l.stats.map((s) => s.label.text), ["올해 꽂은 책", "가장 많이 읽은 달", "다시 읽은 책"]);
    assert.equal(l.logo.text.text, "독서잉");
    assert.equal(l.footer.text, "독서잉에서 나만의 2026 책장");
    assert.equal(l.attribution.text, "도서 정보: 예스24");
    assert.equal(l.shelves[2].spines.length, 2);
    assert.equal(l.shelves.length, 12, "달 모름 책은 선반에 그리지 않고 숫자에만 포함");
    assert.equal(l.shelves[11].lying.length, 10);
  }
  data.summary = { totalFinished: 1, mostReadMonths: [], mostReadCount: 0, rereadBooks: 0 };
  assert.deepEqual(layoutShareImage(data, "9x16", measure).stats.map((s) => s.value.text), ["1권", "-", "0권"]);
});

check("N1 두 열: 1~6월은 왼쪽 열 같은 x, 7~12월은 오른쪽 열 같은 x, n월과 n+6월은 같은 줄, 위에서 아래로", () => {
  for (const ratio of RATIOS) {
    const l = layoutShareImage(input({ perMonth: () => 2 }), ratio, measure);
    const left = l.shelves.slice(0, 6);
    const rightCol = l.shelves.slice(6);
    assert.deepEqual(left.map((s) => s.key), [1, 2, 3, 4, 5, 6]);
    assert.deepEqual(rightCol.map((s) => s.key), [7, 8, 9, 10, 11, 12]);
    for (let i = 0; i < 6; i++) {
      assert.equal(left[i].row.x, left[0].row.x, `${ratio}: 왼쪽 열 x`);
      assert.equal(rightCol[i].row.x, rightCol[0].row.x, `${ratio}: 오른쪽 열 x`);
      assert.equal(left[i].row.y, rightCol[i].row.y, `${ratio}: ${i + 1}월·${i + 7}월 같은 줄`);
      if (i > 0) assert.ok(left[i].row.y >= bottom(left[i - 1].row), `${ratio}: 위에서 아래로`);
    }
    assert.ok(right(left[0].row) <= rightCol[0].row.x, `${ratio}: 두 열이 겹침`);
  }
});

check("N2 캔버스 밖으로 나가는 상자 없음, 머리말 < 틀 < 숫자 < 하단, 숫자 3열·하단 두 문구 겹치지 않음", () => {
  const data = input({ perMonth: () => 3, someday: 2, reading: 10 });
  data.summary = { totalFinished: 38, mostReadMonths: [1, 5, 12], mostReadCount: 3, rereadBooks: 12 };
  for (const ratio of RATIOS) {
    for (const nickname of [null, "책벌레", NICK_50]) {
      const l = layoutShareImage(data, ratio, measure, nickname);
      const canvas = { x: 0, y: 0, w: l.width, h: l.height };
      const label = `${ratio} ${nickname?.length ?? "없음"}`;
      assert.ok(inside(l.logo.icon, canvas), `${label}: 로고 아이콘`);
      const texts = [l.logo.text, l.year, ...l.owner, ...l.stats.flatMap((s) => [s.value, s.label]), l.footer, l.attribution];
      for (const t of texts) assert.ok(inside(tb(t), canvas), `${label}: "${t.text.length}글자" 문구가 캔버스 밖`);
      assert.ok(headingBottom(l) <= l.frame.y, `${label}: 머리말 < 틀`);
      assert.ok(bottom(l.frame) <= statsTop(l), `${label}: 틀 < 숫자`);
      assert.ok(statsBottom(l) <= footerTop(l), `${label}: 숫자 < 하단`);
      // 닉네임 줄은 2026 오른쪽
      for (const o of l.owner) assert.ok(tb(o).x >= right(tb(l.year)), `${label}: 닉네임이 2026과 겹침`);
      // 숫자 3열: 열 사이 겹치지 않음
      for (let i = 1; i < 3; i++) {
        const prev = [tb(l.stats[i - 1].value), tb(l.stats[i - 1].label)];
        const cur = [tb(l.stats[i].value), tb(l.stats[i].label)];
        for (const a of prev) for (const b of cur) assert.ok(!overlaps(a, b), `${label}: 숫자 ${i}·${i + 1}열 겹침`);
      }
      assert.ok(!overlaps(tb(l.footer), tb(l.attribution)), `${label}: 하단 문구와 출처 겹침`);
    }
  }
});

check("N3 달 모름 책: 선반에는 그리지 않고 '올해 꽂은 책'(서버 totalFinished, 달 모름 포함)에 들어감", () => {
  for (const ratio of RATIOS) {
    const data = input({ perMonth: (m) => (m === 3 ? 2 : 0), someday: 5 });
    assert.equal(data.summary.totalFinished, 7);
    const l = layoutShareImage(data, ratio, measure);
    assert.equal(l.shelves.length, 12);
    assert.equal(
      l.shelves.reduce((s, x) => s + x.spines.length + (x.more ? Number(x.more.text.slice(1)) : 0), 0),
      2,
      `${ratio}: 선반에는 달을 아는 책만`,
    );
    assert.equal(l.stats[0].value.text, "7권", `${ratio}: 달 모름 포함 총 권수`);
  }
});

check("N4 숫자 3개: 일반·동률·달 모름만·재독 0·완독 0, 긴 값은 글자를 줄이고 그래도 넘치면 말줄임", () => {
  assert.deepEqual(shareStats({ totalFinished: 12, mostReadMonths: [8], mostReadCount: 5, rereadBooks: 2 }), {
    total: "12권",
    mostRead: "8월",
    reread: "2권",
  });
  assert.deepEqual(shareStats({ totalFinished: 4, mostReadMonths: [3, 11], mostReadCount: 2, rereadBooks: 0 }), {
    total: "4권",
    mostRead: "3월·11월",
    reread: "0권",
  });
  assert.equal(shareStats({ totalFinished: 2, mostReadMonths: [], mostReadCount: 0, rereadBooks: 0 }).mostRead, "-");
  assert.deepEqual(shareStats({ totalFinished: 0, mostReadMonths: [], mostReadCount: 0, rereadBooks: 0 }), {
    total: "0권",
    mostRead: "-",
    reread: "0권",
  });

  assert.deepEqual(fitStatValue("8월", 300, 66, 36, measure), { text: "8월", fontPx: 66 });
  const tie = fitStatValue("3월·11월", 300, 66, 36, measure);
  assert.equal(tie.text, "3월·11월", "동률 두 달은 글자만 줄임");
  assert.ok(tie.fontPx < 66 && tie.fontPx >= 36);
  assert.ok(measure(tie.text, tie.fontPx) <= 300);
  const all = fitStatValue("1월·2월·3월·4월·5월·6월·7월·8월·9월·10월·11월·12월", 300, 66, 36, measure);
  assert.ok(all.text.endsWith("…"), "최소 크기로도 넘치면 말줄임");
  assert.equal(all.fontPx, 36);
  assert.ok(measure(all.text, all.fontPx) <= 300);

  // 배치: 동률 세 달도 열 너비 안 (N2에서 겹침 검사), 값은 yearStats 문구 그대로
  const data = input({ perMonth: () => 1 });
  data.summary = { totalFinished: 12, mostReadMonths: [3, 11], mostReadCount: 1, rereadBooks: 0 };
  for (const ratio of RATIOS) {
    assert.deepEqual(layoutShareImage(data, ratio, measure).stats.map((s) => s.value.text), ["12권", "3월·11월", "0권"]);
  }
});

check("N5 닉네임: 'OO의'/'책장', 길면 말줄임, 없으면 '나의 2026 책장'", () => {
  assert.equal(fitOwnerLine("책벌레", 500, 51, measure), "책벌레의");
  assert.equal(fitOwnerLine("  책벌레 ", 500, 51, measure), "책벌레의");
  const long = fitOwnerLine(NICK_50, 300, 30, measure);
  assert.ok(long.endsWith("…의"), "긴 닉네임은 말줄임 + 의");
  assert.ok(measure(long, 30) <= 300);
  assert.ok(NICK_50.startsWith(long.slice(0, -2)));
  assert.equal(fitOwnerLine("😀".repeat(10), 120, 30, measure), "😀😀…의", "서로게이트 쌍을 쪼개지 않음");
  for (const empty of [null, "", "   "]) assert.equal(fitOwnerLine(empty, 300, 30, measure), "나의");
  assert.equal(fitOwnerLine("책벌레", 60, 30, measure), "나의", "한 글자 + 말줄임도 안 들어가면 '나의'");

  for (const ratio of RATIOS) {
    const data = input({ perMonth: () => 1 });
    const named = layoutShareImage(data, ratio, measure, "책벌레");
    assert.equal(named.titleText, "책벌레의 2026 책장");
    assert.equal(named.owner[1].text, "책장");
    for (const empty of [null, undefined, "", "  "]) {
      const l = layoutShareImage(data, ratio, measure, empty);
      assert.equal(l.titleText, "나의 2026 책장");
      assert.deepEqual(l.owner.map((t) => t.text), ["나의", "책장"]);
    }
    const longL = layoutShareImage(data, ratio, measure, NICK_50);
    assert.equal(longL.titleText, `${NICK_50}의 2026 책장`, "데이터 문구는 전체 닉네임");
    assert.ok(longL.owner[0].text.endsWith("…의") || longL.owner[0].text === "나의", `${ratio}: 긴 닉네임 줄`);
    assert.ok(right(tb(longL.owner[0])) <= longL.width, `${ratio}: 닉네임 줄이 캔버스 밖`);
  }
});

check("N6 로고는 왼쪽 위(아이콘 → 글자), 하단 문구는 왼쪽·출처는 오른쪽 같은 줄", () => {
  for (const ratio of RATIOS) {
    const l = layoutShareImage(input({ perMonth: () => 1 }), ratio, measure);
    assert.ok(l.logo.icon.x < l.width / 4 && l.logo.icon.y < l.height / 8, `${ratio}: 로고 위치`);
    assert.ok(tb(l.logo.text).x >= right(l.logo.icon), `${ratio}: 로고 글자는 아이콘 오른쪽`);
    assert.ok(tb(l.year).y >= l.logo.icon.y, `${ratio}: 2026은 로고 아래`);
    assert.equal(l.footer.align, "left");
    assert.equal(l.attribution.align, "right");
    assert.equal(l.footer.y, l.attribution.y);
  }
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
