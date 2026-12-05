/**
 * 연간 책장 계산 확인 스크립트 (테스트 도구 없이 Node 내장 assert만 사용)
 * 실행: cd frontend && node scripts/check-year-shelf.ts
 * 실패하면 assert 에러로 종료 코드 1이 된다.
 */
import assert from "node:assert/strict";
import {
  DEFAULT_SHELF_WIDTH,
  SHELF_SPINE_AREA,
  YEAR_SPINE_MIN_WIDTH,
  YEAR_SPINE_WIDTH,
  fitSpines,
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

console.log(`\n${passed}개 통과`);
