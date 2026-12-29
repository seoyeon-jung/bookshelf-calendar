/**
 * 연간 책장 계산 확인 스크립트 (테스트 도구 없이 Node 내장 assert만 사용)
 * 실행: cd frontend && node scripts/check-year-shelf.ts
 * 실패하면 assert 에러로 종료 코드 1이 된다.
 */
import assert from "node:assert/strict";
import { packCase, type CaseOptions } from "../src/shelf/bookCase.ts";
import { todayKst } from "../src/shelf/date.ts";
import { avatarCrop, DECOR_SIZE, isCharacter, zodiacOf, type DecorKind } from "../src/shelf/decor.ts";
import { isPastYear, parseYearParam, yearAddPath, yearPath } from "../src/shelf/year.ts";
import {
  DEFAULT_SHELF_WIDTH,
  SHELF_SPINE_AREA,
  YEAR_SPINE_MIN_WIDTH,
  YEAR_SPINE_WIDTH,
  fitSpines,
  oncePerBook,
  yearLine,
  lyingStackWidth,
  lyingThickness,
  propKind,
  spinesWidth,
  yearFinishedLabel,
  yearSpine,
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

check("책등: 12월에 지금 읽는 책을 눕혀도 기본 선반 너비를 넘지 않는다", () => {
  const stack = lyingStackWidth([58, 46]);
  const available = DEFAULT_SHELF_WIDTH - stack;
  for (const count of [1, 5, 20, 60]) {
    const fit = fitSpines(count, available);
    assert.ok(spinesWidth(fit) + stack <= DEFAULT_SHELF_WIDTH, `넘침: count=${count}`);
  }
});

// ---- 같은 책은 한 번만 (#107) ----
type B = { userBookId: number; cycleNo: number };
const b = (userBookId: number, cycleNo = 1): B => ({ userBookId, cycleNo });
function shelf(finished: Record<number, B[]>, someday: B[] = [], reading: B[] = []) {
  const months = Array.from({ length: 12 }, (_, i) => ({ month: i + 1, books: finished[i + 1] ?? [] }));
  // 서버 요약은 회독마다 한 권씩 센 값이다. 합친 결과는 이 숫자를 그대로 쓰면 안 된다
  return { months, someday, reading, summary: { totalFinished: 99, mostReadMonths: [1], mostReadCount: 99, rereadBooks: 1 } };
}
const placed = (s: ReturnType<typeof shelf>) => [
  ...s.months.flatMap((m) => m.books.map((x) => `${m.month}월:${x.userBookId}(${x.cycleNo})`)),
  ...s.someday.map((x) => `언젠가:${x.userBookId}(${x.cycleNo})`),
  ...s.reading.map((x) => `읽는 중:${x.userBookId}(${x.cycleNo})`),
];

check("같은 책: 2월·9월에 완독하면 마지막 달(9월)에만 한 번, 전체 1권", () => {
  const r = oncePerBook(shelf({ 2: [b(1)], 9: [b(1, 2)] }));
  assert.deepEqual(placed(r), ["9월:1(2)"]);
  assert.deepEqual(r.summary, { totalFinished: 1, mostReadMonths: [9], mostReadCount: 1, rereadBooks: 1 });
});

check("같은 책: 같은 달에 두 번 완독해도 한 번 (마지막 회독)", () => {
  const r = oncePerBook(shelf({ 5: [b(1), b(2), b(1, 2)] }));
  assert.deepEqual(placed(r), ["5월:2(1)", "5월:1(2)"]);
  assert.equal(r.summary.mostReadCount, 2);
});

check("같은 책: 달을 아는 완독이 '언젠가'보다 먼저, '언젠가'만 두 번이면 거기에 한 번. 회독 수는 가장 큰 값", () => {
  assert.deepEqual(placed(oncePerBook(shelf({ 3: [b(1)] }, [b(1, 2)]))), ["3월:1(2)"]);
  const r = oncePerBook(shelf({}, [b(1), b(1, 2)]));
  assert.deepEqual(placed(r), ["언젠가:1(2)"]);
  assert.deepEqual(r.summary, { totalFinished: 1, mostReadMonths: [], mostReadCount: 0, rereadBooks: 1 });
});

check("같은 책: 올해 완독한 책을 지금 다시 읽으면 완독한 달에만, 다른 읽는 책은 그대로", () => {
  assert.deepEqual(placed(oncePerBook(shelf({ 4: [b(1)] }, [], [b(1, 2), b(7)]))), ["4월:1(1)", "읽는 중:7(1)"]);
});

check("같은 책: 겹치는 책이 없으면 책·순서 그대로, 권수는 꽂힌 책 수와 같다 (한 달 0·1·7·15·40권)", () => {
  let id = 0;
  const many = (n: number) => Array.from({ length: n }, () => b(++id));
  const input = shelf({ 2: many(1), 3: many(7), 4: many(15), 5: many(40) }, many(2));
  const r = oncePerBook(input);
  assert.deepEqual(placed(r), placed(input));
  assert.deepEqual(r.summary, { totalFinished: 65, mostReadMonths: [5], mostReadCount: 40, rereadBooks: 1 });
  assert.deepEqual(oncePerBook(shelf({ 3: [b(1)], 11: [b(2)] })).summary.mostReadMonths, [3, 11]);
  assert.equal(oncePerBook(shelf({})).summary.totalFinished, 0);
});

check("제목 아래 한 줄: 가장 많이 읽은 달 하나·여럿·없음, 네 달 이상 같으면 달은 뺀다", () => {
  const line = (totalFinished: number, mostReadMonths: number[]) => yearLine({ totalFinished, mostReadMonths });
  assert.deepEqual(line(40, [7]), { total: "40권", rest: "을 읽었고, 7월에 가장 많이 읽었습니다" });
  assert.deepEqual(line(6, [3, 11]), { total: "6권", rest: "을 읽었고, 3월·11월에 가장 많이 읽었습니다" });
  assert.deepEqual(line(2, []), { total: "2권", rest: "을 읽었습니다" });
  assert.deepEqual(line(4, [1, 2, 3, 4]), { total: "4권", rest: "을 읽었습니다" });
});

// ---- 한 달 = 한 칸 책장 (#141) ----
const CASE: CaseOptions = { width: 366, gap: 6, pad: 20, itemGap: 1, minCell: 46, emptyCell: 64, minDecor: 54 };

check("칸 채우기: 어떤 권수·두께·화면 폭이든 책 누락 없음, 줄 폭이 딱 맞음, 1권만 떨어지지 않음", () => {
  for (const width of [296, 336, 366, 406]) {
    for (let n = 0; n <= 150; n += 3) {
      let id = 0;
      const groups = Array.from({ length: 12 }, (_, m) => ({
        key: m + 1,
        items: Array.from({ length: (n * ((m * 5) % 7)) >> 5 }, () => ({ id: ++id, w: 10 + ((id * 7) % 45) })),
      }));
      const rows = packCase(groups, (b) => b.w, { ...CASE, width });
      const cells = rows.flat().flatMap((c) => (c.kind === "books" ? [c] : []));
      assert.deepEqual(cells.flatMap((c) => c.items.map((b) => b.id)), Array.from({ length: id }, (_, i) => i + 1));
      assert.deepEqual([...new Set(cells.map((c) => c.key))], groups.map((g) => g.key), "책이 없는 달도 칸이 있다");
      for (const row of rows) {
        const total = CASE.gap + row.reduce((sum, c) => sum + c.width + CASE.gap, 0);
        assert.ok(Math.abs(total - width) < 0.001, `${width}px ${n}: ${total}`);
      }
      cells.forEach((c, i) => {
        assert.ok(c.width >= CASE.minCell);
        assert.equal(c.continued, i > 0 && cells[i - 1].key === c.key);
        if (c.continued) assert.ok(c.items.length >= 2 && cells[i - 1].items.length >= 2);
      });
    }
  }
});

check("책등 크기: 이미지가 있으면 실제 비율, 불러오기 전·실패·이미지 없음도 칸 높이 안", () => {
  const book = { spineUrl: "x", lengthMm: 200, thicknessMm: 20 };
  assert.deepEqual(yearSpine(book, { kind: "loaded", naturalWidth: 40, naturalHeight: 400 }), { kind: "image", width: 14, height: 144, loading: false });
  assert.deepEqual(yearSpine(book, undefined), { kind: "image", width: 14, height: 144, loading: true });
  assert.equal(yearSpine(book, { kind: "failed" }).kind, "color");
  assert.equal(yearSpine(book, { kind: "loaded", naturalWidth: 400, naturalHeight: 400 }).kind, "color", "이미지 준비중 그림");
  assert.deepEqual(yearSpine({ spineUrl: null, lengthMm: null, thicknessMm: null }, undefined), { kind: "color", width: 20, height: 144, loading: false });
  for (const lengthMm of [null, 0, 90, 188, 257, 400]) {
    const { height, width } = yearSpine({ ...book, lengthMm, thicknessMm: 90 }, undefined);
    assert.ok(height >= 118 && height <= 156 && width <= height * 0.35);
  }
});

check("띠 동물: 1월 쥐 ~ 12월 돼지, 모두 다르고 그림 크기가 있다", () => {
  const animals = Array.from({ length: 12 }, (_, i) => zodiacOf(i + 1));
  assert.deepEqual([animals[0], animals[2], animals[11]], ["rat", "tiger", "pig"]);
  assert.equal(new Set(animals).size, 12);
  for (const a of animals) assert.ok(DECOR_SIZE[a].width > 0);
});

check("프로필 사진: 모든 캐릭터가 동그라미를 아래까지 채우고 좌우로 넘치지 않는다", () => {
  const characters = (Object.keys(DECOR_SIZE) as DecorKind[]).filter(isCharacter);
  assert.equal(characters.length, 16);
  for (const kind of characters) {
    const { width, height, left, top } = avatarCrop(kind, 76);
    assert.ok(left >= 0 && left + width <= 76.001, kind);
    assert.ok(top + height >= 76, `${kind}: 아래가 빈다`);
  }
});

check("연도 선택(#119): 2000년~올해만, 나머지는 올해", () => {
  const today = "2027-01-01";
  assert.equal(parseYearParam("2026", today), 2026);
  assert.equal(parseYearParam("2000", today), 2000);
  for (const bad of [null, "", "abc", "2028", "1999", "0000", "2026.0", " 2026", "-2026", "02026"]) {
    assert.equal(parseYearParam(bad, today), 2027, String(bad));
  }
});

check("연도 선택(#119): KST로 새해가 되는 순간 2026은 지난 해가 된다", () => {
  const before = todayKst(new Date("2026-12-31T14:59:59Z"));
  const after = todayKst(new Date("2026-12-31T15:00:00Z"));
  assert.equal(isPastYear(2026, before), false);
  assert.equal(isPastYear(2026, after), true);
  assert.equal(parseYearParam(null, before), 2026);
  assert.equal(parseYearParam(null, after), 2027);
  assert.equal(yearPath(2026, before), "/year");
  assert.equal(yearPath(2026, after), "/year?year=2026");
  assert.equal(yearAddPath(2026), "/year/add?year=2026");
});

console.log(`\n${passed}개 통과`);
