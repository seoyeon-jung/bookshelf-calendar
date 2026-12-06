/**
 * 연간 책장 계산 확인 스크립트 (테스트 도구 없이 Node 내장 assert만 사용)
 * 실행: cd frontend && node scripts/check-year-shelf.ts
 * 실패하면 assert 에러로 종료 코드 1이 된다.
 */
import assert from "node:assert/strict";
import {
  DEFAULT_SHELF_WIDTH,
  MORE_BADGE_WIDTH,
  SHELF_SPINE_AREA,
  YEAR_HEIGHT_DEFAULT,
  YEAR_HEIGHT_MIN,
  YEAR_PX_PER_MM,
  YEAR_SPINE_GAP,
  YEAR_WIDTH_DEFAULT,
  YEAR_SPINE_MIN_WIDTH,
  YEAR_SPINE_WIDTH,
  fitSpines,
  fitVariableSpines,
  variableSpinesWidth,
  yearImageWidth,
  yearSpineHeight,
  yearSpineWidth,
  lyingStackWidth,
  lyingThickness,
  propKind,
  shelfCountLabel,
  spinesWidth,
  yearFinishedLabel,
  yearStats,
  yearSummary,
} from "../src/shelf/yearShelf.ts";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  passed++;
  console.log(`ok - ${name}`);
}

check("요약: 완독 0권이면 empty", () => {
  assert.deepEqual(yearSummary({ totalFinished: 0, mostReadMonths: [], rereadBooks: 0 }), { empty: true });
});

check("요약: 가장 많이 읽은 달 1개", () => {
  assert.deepEqual(yearSummary({ totalFinished: 3, mostReadMonths: [3], rereadBooks: 0 }), {
    empty: false,
    total: "총 3권",
    mostRead: "3월",
    reread: null,
  });
});

check("요약: 동률 2개 달이면 모두, 재독이 있으면 표시", () => {
  assert.deepEqual(yearSummary({ totalFinished: 4, mostReadMonths: [3, 11], rereadBooks: 1 }), {
    empty: false,
    total: "총 4권",
    mostRead: "3월·11월",
    reread: "재독 1권",
  });
});

check("요약: 달 모름 완독만 있으면 가장 많이 읽은 달 없음", () => {
  assert.deepEqual(yearSummary({ totalFinished: 2, mostReadMonths: [], rereadBooks: 0 }), {
    empty: false,
    total: "총 2권",
    mostRead: null,
    reread: null,
  });
});

check("완독 시점: DAY·MONTH·YEAR (MONTH·YEAR는 날짜로 보이지 않는다)", () => {
  assert.equal(yearFinishedLabel("2026-03-14", "DAY"), "3월 14일 완독");
  assert.equal(yearFinishedLabel("2026-03-01", "MONTH"), "3월 중 완독");
  assert.equal(yearFinishedLabel("2026-01-01", "YEAR"), "2026 완독");
  assert.equal(yearFinishedLabel("2026-12-05", "DAY"), "12월 5일 완독");
});

check("책등: 적으면 기본 두께", () => {
  assert.deepEqual(fitSpines(2, DEFAULT_SHELF_WIDTH), { width: YEAR_SPINE_WIDTH, visible: 2, hidden: 0 });
  assert.deepEqual(fitSpines(0, DEFAULT_SHELF_WIDTH), { width: YEAR_SPINE_WIDTH, visible: 0, hidden: 0 });
});

check("책등: 책이 많아도 선반 너비를 넘지 않는다 (최소 두께 이상, 권수 보존)", () => {
  const twelfthStack = lyingStackWidth(Array.from({ length: 10 }, () => 58));
  for (const available of [DEFAULT_SHELF_WIDTH, 250, DEFAULT_SHELF_WIDTH - twelfthStack, 30]) {
    for (const count of [1, 2, 10, 21, 22, 50, 51, 200]) {
      const fit = fitSpines(count, available);
      const label = `count=${count}, available=${available}`;
      assert.ok(spinesWidth(fit) <= available, `넘침: ${label}`);
      assert.ok(fit.width >= YEAR_SPINE_MIN_WIDTH, `최소 두께 미만: ${label}`);
      assert.ok(fit.width <= YEAR_SPINE_WIDTH, `기본 두께 초과: ${label}`);
      assert.equal(fit.visible + fit.hidden, count, `권수 불일치: ${label}`);
    }
  }
});

check("책등: 316px에 50권이면 줄여서 모두, 200권이면 일부 + 나머지", () => {
  const fifty = fitSpines(50, DEFAULT_SHELF_WIDTH);
  assert.equal(fifty.hidden, 0);
  assert.ok(fifty.width < YEAR_SPINE_WIDTH);
  const many = fitSpines(200, DEFAULT_SHELF_WIDTH);
  assert.ok(many.visible > 0 && many.hidden > 0);
  assert.ok(spinesWidth(many) <= DEFAULT_SHELF_WIDTH);
});

check("눕힌 책: 10권이 책등 영역 높이 안에 쌓인다", () => {
  assert.ok(lyingThickness(10) * 10 <= SHELF_SPINE_AREA);
  assert.ok(lyingThickness(30) * 30 <= SHELF_SPINE_AREA);
  assert.equal(lyingStackWidth([]), 0);
  assert.ok(lyingStackWidth([34, 58]) >= 58);
});

check("소품: 달마다 정해져 있다", () => {
  assert.equal(propKind(1), "plant");
  assert.equal(propKind(2), "bookend");
  assert.equal(propKind(3), "frame");
  assert.equal(propKind(4), "plant");
  assert.equal(propKind(12), "frame");
});

check("숫자 카드: 완독 0권이면 empty", () => {
  assert.deepEqual(yearStats({ totalFinished: 0, mostReadMonths: [], mostReadCount: 0, rereadBooks: 0 }), {
    empty: true,
  });
});

check("숫자 카드: 총 권수, 가장 많이 읽은 달 1개와 그 달 권수, 재독 권수", () => {
  assert.deepEqual(yearStats({ totalFinished: 12, mostReadMonths: [8], mostReadCount: 5, rereadBooks: 2 }), {
    empty: false,
    total: "12권",
    mostRead: "8월",
    mostReadCount: "5권",
    reread: "2권",
  });
});

check("숫자 카드: 가장 많이 읽은 달 동률이면 모두 (권수는 한 번)", () => {
  assert.deepEqual(yearStats({ totalFinished: 4, mostReadMonths: [3, 11], mostReadCount: 2, rereadBooks: 0 }), {
    empty: false,
    total: "4권",
    mostRead: "3월·11월",
    mostReadCount: "2권",
    reread: "0권",
  });
  const three = yearStats({ totalFinished: 3, mostReadMonths: [1, 5, 12], mostReadCount: 1, rereadBooks: 0 });
  assert.ok(!three.empty);
  assert.equal(three.mostRead, "1월·5월·12월");
  assert.equal(three.mostReadCount, "1권");
});

check("숫자 카드: 달 모름 완독만 있으면 가장 많이 읽은 달 없음, 재독 0권도 카드는 표시", () => {
  assert.deepEqual(yearStats({ totalFinished: 2, mostReadMonths: [], mostReadCount: 0, rereadBooks: 0 }), {
    empty: false,
    total: "2권",
    mostRead: null,
    mostReadCount: null,
    reread: "0권",
  });
});

check("선반 권수: N권, 0권이면 숨긴다(null)", () => {
  assert.equal(shelfCountLabel(0), null);
  assert.equal(shelfCountLabel(1), "1권");
  assert.equal(shelfCountLabel(12), "12권");
});

check("책등: 12월에 지금 읽는 책을 눕혀도 기본 선반 너비를 넘지 않는다", () => {
  const stack = lyingStackWidth([58, 46]);
  const available = DEFAULT_SHELF_WIDTH - stack;
  for (const count of [1, 5, 20, 60]) {
    const fit = fitSpines(count, available);
    assert.ok(spinesWidth(fit) + stack <= DEFAULT_SHELF_WIDTH, `넘침: count=${count}`);
  }
});

// ---- 실제 비율 책등 (#79): 1mm = 0.25px, 지금 선반 높이(58px) 안 ----
check("실제 비율 높이: 세로(mm) × 0.25px, 40~58px로 보정 (200mm → 50px), 모르면 50px", () => {
  assert.equal(YEAR_PX_PER_MM, 0.25);
  assert.equal(YEAR_HEIGHT_MIN, 40);
  assert.equal(YEAR_HEIGHT_DEFAULT, 50);
  assert.equal(yearSpineHeight(200), 50);
  assert.equal(yearSpineHeight(188), 47);
  assert.equal(yearSpineHeight(210), 53);
  assert.equal(yearSpineHeight(225), 56);
  assert.equal(yearSpineHeight(170), 43);
  assert.equal(yearSpineHeight(160), 40);
  assert.equal(yearSpineHeight(150), 40);
  assert.equal(yearSpineHeight(232), 58);
  assert.equal(yearSpineHeight(300), 58);
  assert.equal(yearSpineHeight(null), 50);
  assert.equal(yearSpineHeight(0), 50);
});

check("실제 비율 높이: 세로 순서 유지, 언제나 선반 책등 영역(58px) 안", () => {
  let prev = 0;
  for (let mm = 1; mm <= 400; mm++) {
    const h = yearSpineHeight(mm);
    assert.ok(h >= prev && h >= 40 && h <= SHELF_SPINE_AREA, `${mm}mm`);
    prev = h;
  }
});

check("실제 비율 폭(이미지 전·대체): 두께(mm) × 0.25px, 최소 4px, 상한 높이 × 0.35, 모르면 5px", () => {
  assert.equal(YEAR_WIDTH_DEFAULT, 5);
  assert.equal(yearSpineWidth(20, 50), 5);
  assert.equal(yearSpineWidth(40, 50), 10);
  assert.equal(yearSpineWidth(15, 50), 4);
  assert.equal(yearSpineWidth(10, 50), 4);
  assert.equal(yearSpineWidth(100, 50), 17);
  assert.equal(yearSpineWidth(100, 40), 14);
  assert.equal(yearSpineWidth(null, 50), 5);
  assert.equal(yearSpineWidth(0, 50), 5);
  let prev = 0;
  for (let mm = 1; mm <= 200; mm++) {
    const w = yearSpineWidth(mm, 50);
    assert.ok(w >= prev && w >= YEAR_SPINE_MIN_WIDTH && w <= 17, `${mm}mm`);
    prev = w;
  }
});

check("실제 비율 폭(이미지): 이미지 폭/높이 × 책등 높이, 최소 4px, 상한 높이 × 0.35", () => {
  assert.equal(yearImageWidth(30, 300, 50), 5);
  assert.equal(yearImageWidth(60, 300, 50), 10);
  assert.equal(yearImageWidth(10, 300, 50), 4);
  assert.equal(yearImageWidth(60, 200, 58), 17);
  assert.equal(yearImageWidth(100, 200, 50), 17);
});

check("가변 폭 줄이기: 0권이면 빈 결과, 들어가면 원래 폭 그대로 (딱 맞는 경우 포함)", () => {
  assert.deepEqual(fitVariableSpines([], 100), { widths: [], visible: 0, hidden: 0 });
  assert.deepEqual(fitVariableSpines([5, 10, 6], 100), { widths: [5, 10, 6], visible: 3, hidden: 0 });
  // 5 + 2 + 10 + 2 + 6 = 25
  assert.deepEqual(fitVariableSpines([5, 10, 6], 25), { widths: [5, 10, 6], visible: 3, hidden: 0 });
});

check("가변 폭 줄이기: 넘치면 같은 비율로 줄이고(내림) 순서·권수 유지", () => {
  // 1px 모자람: 남는 너비 20 / 원래 합 21 → [4.76, 9.52, 5.71] 내림
  assert.deepEqual(fitVariableSpines([5, 10, 6], 24), { widths: [4, 9, 5], visible: 3, hidden: 0 });
});

check("가변 폭 줄이기: 최소 폭(4px)에 닿은 책은 그대로 두고 나머지만 다시 줄인다", () => {
  // 간격 4, 남는 16: 처음 비율이면 [2, 2, 11] → 앞 두 권은 4px로 두고 남는 8을 마지막 책에
  assert.deepEqual(fitVariableSpines([4, 4, 20], 20), { widths: [4, 4, 8], visible: 3, hidden: 0 });
});

check("가변 폭 줄이기: 최소 폭으로도 안 들어가면 앞에서부터 들어가는 만큼 + '+N' (배지 너비 포함)", () => {
  const fit = fitVariableSpines(Array(100).fill(5), DEFAULT_SHELF_WIDTH);
  // (316 - 24) / (4 + 2) = 48.6 → 48권
  assert.equal(fit.visible, 48);
  assert.equal(fit.hidden, 52);
  assert.ok(fit.widths.every((w) => w === YEAR_SPINE_MIN_WIDTH));
  assert.equal(fit.widths.length, 48);
  assert.ok(variableSpinesWidth(fit) <= DEFAULT_SHELF_WIDTH);
  assert.equal(variableSpinesWidth(fit), 48 * 4 + 47 * YEAR_SPINE_GAP + YEAR_SPINE_GAP + MORE_BADGE_WIDTH);
});

check("가변 폭 줄이기: 여러 경우에 합계가 너비 안, 권수 보존, 최소 폭 이상, 두꺼운 책이 더 얇아지지 않음", () => {
  const cases: [number[], number][] = [
    [[5, 17, 4, 9, 12, 6], 40],
    [[17, 17, 17, 17], 50],
    [Array.from({ length: 30 }, (_, i) => 4 + (i % 14)), 316],
    [Array.from({ length: 60 }, (_, i) => 4 + ((i * 7) % 14)), 200],
    [[10], 3],
  ];
  for (const [widths, available] of cases) {
    const fit = fitVariableSpines(widths, available);
    assert.equal(fit.visible + fit.hidden, widths.length);
    assert.equal(fit.widths.length, fit.visible);
    assert.ok(fit.widths.every((w) => w >= YEAR_SPINE_MIN_WIDTH));
    if (fit.visible > 0 || widths.length === 0) {
      assert.ok(variableSpinesWidth(fit) <= available, `넘침: ${available}`);
    }
    for (let i = 0; i < fit.visible; i++) {
      for (let j = 0; j < fit.visible; j++) {
        if (widths[i] > widths[j]) assert.ok(fit.widths[i] >= fit.widths[j], `순서: ${i}, ${j}`);
      }
    }
  }
});

check("가변 폭 줄이기: 12월에 눕힌 책(실제 비율 길이)이 있어도 선반 너비를 넘지 않는다", () => {
  const stack = lyingStackWidth([yearSpineHeight(225), yearSpineHeight(188)]);
  const available = DEFAULT_SHELF_WIDTH - stack;
  for (const count of [1, 5, 20, 60]) {
    const fit = fitVariableSpines(Array(count).fill(10), available);
    assert.ok(variableSpinesWidth(fit) + stack <= DEFAULT_SHELF_WIDTH, `넘침: count=${count}`);
  }
});

console.log(`\n${passed}개 통과`);
