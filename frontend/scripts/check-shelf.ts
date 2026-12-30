/**
 * 책장 계산 함수 확인 스크립트 (테스트 도구 없이 Node 내장 assert만 사용)
 * 실행: cd frontend && node scripts/check-shelf.ts
 * Node 22.18+/23.6+는 TS 타입을 지우고 바로 실행한다. 실패하면 assert 에러로 종료 코드 1이 된다.
 */
import assert from "node:assert/strict";
import {
  addMonths,
  dayOfWeek,
  daysInMonth,
  monthGrid,
  todayKst,
} from "../src/shelf/date.ts";
import { heightLevelOf, spineColorVar, spineHeight, spineInkVar } from "../src/shelf/spineSize.ts";
import { cellDepth, decorSpots, weekCells } from "../src/shelf/bookCase.ts";
import { isCharacter } from "../src/shelf/decor.ts";
import { DAY_SPINE_HEIGHT, dayBooks, daySpine, titleBox, titleColumns } from "../src/shelf/dayBooks.ts";
import { scatterBooks } from "../src/shelf/scatter.ts";
import { LINE_HEIGHT, spineTitle, titleRoom } from "../src/shelf/colorSpine.ts";
import { buildMockMonth } from "../src/mocks/calendar.ts";
import { miniSpineColor, monthSummary, readingPreview, summaryLine } from "../src/shelf/monthShelf.ts";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  passed++;
  console.log(`ok - ${name}`);
}

// ---- 날짜 ----
check("KST 오늘: UTC 2026-12-01 15:00은 KST 12-02", () => {
  assert.equal(todayKst(new Date("2026-12-01T15:00:00Z")), "2026-12-02");
  assert.equal(todayKst(new Date("2026-12-01T14:59:59Z")), "2026-12-01");
});

check("요일: 2026-11-01 일요일, 2026-12-02 수요일", () => {
  assert.equal(dayOfWeek("2026-11-01"), 0);
  assert.equal(dayOfWeek("2026-12-02"), 3);
});

check("월 이동: 연도 경계", () => {
  assert.equal(addMonths("2026-12", 1), "2027-01");
  assert.equal(addMonths("2026-01", -1), "2025-12");
  assert.equal(daysInMonth("2026-02"), 28);
  assert.equal(daysInMonth("2028-02"), 29);
});

check("달력 칸: 항상 42칸, 첫 칸은 일요일", () => {
  for (const m of ["2026-10", "2026-11", "2026-12", "2027-02"]) {
    const grid = monthGrid(m);
    assert.equal(grid.length, 42);
    assert.equal(dayOfWeek(grid[0].date), 0);
    assert.equal(grid.filter((c) => c.inMonth).length, daysInMonth(m));
  }
  // 2026-12-01은 화요일 → 앞 2칸은 11월
  const dec = monthGrid("2026-12");
  assert.equal(dec[0].date, "2026-11-29");
  assert.equal(dec[0].inMonth, false);
  assert.equal(dec[2].date, "2026-12-01");
});

// ---- 두께·높이·색 ----
check("높이: 단계가 클수록 높고 58px을 넘지 않음", () => {
  const hs = [1, 2, 3, 4].map(spineHeight);
  assert.deepEqual(hs, [...hs].sort((a, b) => a - b));
  assert.ok(Math.max(...hs) <= 58);
});

check("색: 토큰 키만 CSS 변수로, 모르는 값은 spine-1", () => {
  assert.equal(spineColorVar("spine-3"), "var(--spine-3)");
  assert.equal(spineColorVar("#ff0000"), "var(--spine-1)");
  assert.equal(spineColorVar("spine-9"), "var(--spine-1)");
});

check("책 글자색: 책 색과 같은 번호, 모르는 값은 1번 색의 글자색 (#105)", () => {
  assert.equal(spineInkVar("spine-3"), "var(--spine-3-ink)");
  assert.equal(spineInkVar("#ff0000"), "var(--spine-1-ink)");
  assert.equal(spineInkVar("spine-9"), "var(--spine-1-ink)");
});

// ---- 실제 책등으로 꽂은 책 (#106, #153) ----
/** 390px 화면의 날짜 칸 안쪽 너비 */
const CELL = 45;
const total = (widths: number[]) => widths.reduce((a, b) => a + b, 0) + Math.max(0, widths.length - 1);
const booksOf = (...widths: number[]) => widths.map((width, id) => ({ id, width }));

check("책등 폭: 이미지의 실제 비율(10~35px), 없음·실패·'이미지 준비중'은 14px 색 책", () => {
  const loaded = (naturalWidth: number, naturalHeight: number) => daySpine("x", { kind: "loaded", naturalWidth, naturalHeight });
  assert.deepEqual(loaded(80, 400), { kind: "image", width: 20, loading: false });
  assert.deepEqual(loaded(36, 400), { kind: "image", width: 10, loading: false }, "얇은 책도 10px");
  assert.deepEqual(loaded(140, 400), { kind: "image", width: 35, loading: false });
  const color = { kind: "color", width: 14, loading: false };
  assert.deepEqual(loaded(280, 400), color, "이미지 준비중 그림");
  assert.deepEqual(daySpine("x", { kind: "failed" }), color);
  assert.deepEqual(daySpine(null, undefined), color);
  assert.deepEqual(daySpine("x", undefined), { kind: "image", width: 14, loading: true });
});

check("책 높이: 날짜 숫자(22px)와 바닥(4px)을 뺀 칸 안에 들어간다", () => {
  assert.ok(DAY_SPINE_HEIGHT <= 130 - 22 - 4);
});

check("하루 3권까지 꽂고 나머지는 +N (앞에서부터). 색 책 세 권도 390px 칸에 들어간다", () => {
  const books = booksOf(14, 14, 14, 14, 14);
  assert.deepEqual(dayBooks(books, CELL), { shown: books.slice(0, 3), hidden: 2 });
  assert.deepEqual(dayBooks(booksOf(30, 20, 10), CELL).hidden, 2, "두꺼운 책이 있으면 덜 꽂는다");
  assert.deepEqual(dayBooks([], CELL), { shown: [], hidden: 0 });
});

check("어떤 책등 폭·칸 너비든: 칸을 넘지 않음, 폭을 줄이지 않음, 보이는 책 + 숨은 권수 = 그날 권수", () => {
  const samples = [10, 14, 20, 28, 35];
  // 320px 휴대폰(약 35px)부터 430px(약 51px)까지
  for (let cell = 35; cell <= 51; cell++) {
    for (const x of samples) {
      for (const y of samples) {
        for (const books of [booksOf(x), booksOf(x, y), booksOf(x, y, 12), booksOf(x, y, ...Array<number>(8).fill(10))]) {
          const { shown, hidden } = dayBooks(books, cell);
          assert.ok(total(shown.map((b) => b.width)) <= cell, `${cell}px 칸에 ${shown.map((b) => b.width)}`);
          assert.deepEqual(shown, books.slice(0, shown.length));
          assert.equal(shown.length + hidden, books.length);
          assert.ok(shown.length >= 1 && shown.length <= 3);
        }
      }
    }
  }
});

check("책등 이미지가 없는 책(#155): 어떤 제목·크기든 줄이 책 폭을 넘지 않고, 들어가는 제목은 다 보인다", () => {
  for (let width = 14; width <= 54; width++) {
    for (const height of [100, 118, 144, 156]) {
      for (let length = 1; length <= 40; length++) {
        const { fontSize, lines } = spineTitle("가".repeat(length), width, height);
        assert.ok(fontSize >= 9 && fontSize <= 13);
        assert.ok(lines * fontSize * LINE_HEIGHT <= width, `폭 ${width}: ${fontSize}px ${lines}줄`);
        if (length * 9 <= titleRoom(height)) assert.ok(length * fontSize <= titleRoom(height) && lines === 1);
      }
    }
  }
  assert.deepEqual(spineTitle("여름의 끝", 14, 100), { fontSize: 9, lines: 1 });
  assert.equal(spineTitle("바다가 들리는 방에서 보낸 아주 긴 여름", 30, 144).lines, 2);
});

check("제목 줄 수: 글자가 잘리지 않게 두께에 들어가는 만큼만 (1~3줄)", () => {
  assert.deepEqual([14, 20, 29, 30, 42, 43].map(titleColumns), [1, 1, 1, 2, 2, 3]);
});

check("제목 종이: 짧은 제목은 두꺼운 책에서도 한 줄, 긴 제목만 폭이 허락하는 만큼 여러 줄", () => {
  assert.equal(titleBox("여름의 끝", 42, 95).columns, 1);
  assert.equal(titleBox("바다가 들리는 방", 40, 95).columns, 2);
  assert.equal(titleBox("바다가 들리는 방", 20, 95).columns, 1);
});

const free = (pattern: string) => [...pattern].map((c) => ({ spines: c === "." ? [] : [1] }));

check("한 주를 칸으로: 책이 이어진 날은 한 칸, 빈 날은 세 칸까지. 7일을 빠짐없이 덮는다", () => {
  const spans = (pattern: string) => weekCells(free(pattern)).map((c) => `${c.startCol}+${c.span}${c.empty ? "." : "x"}`);
  assert.deepEqual(spans("..xxx.x"), ["0+2.", "2+3x", "5+1.", "6+1x"]);
  assert.deepEqual(spans("......."), ["0+3.", "3+3.", "6+1."]);
  for (let bits = 0; bits < 128; bits++) {
    const pattern = Array.from({ length: 7 }, (_, i) => (bits & (1 << i) ? "x" : ".")).join("");
    let col = 0;
    for (const c of weekCells(free(pattern))) {
      assert.equal(c.startCol, col, pattern);
      col += c.span;
    }
    assert.equal(col, 7, pattern);
  }
});

check("칸 깊이: 왼쪽 칸은 왼쪽 벽, 위 칸은 천장이 더 보인다. 가운데는 좌우가 같다", () => {
  const [left, middle, right] = [0, 0.5, 1].map((x) => cellDepth(x, 0.5));
  assert.ok(left.left > left.right && right.right > right.left && middle.left === middle.right);
  assert.ok(cellDepth(0.5, 0).top > cellDepth(0.5, 1).top && cellDepth(0.5, 1).bottom > cellDepth(0.5, 0).bottom);
});

check("소품: 빈 칸에만 하나씩, 넓은 칸은 캐릭터 먼저, 한 달 열 개까지, 다시 열어도 같다", () => {
  const weeks = ["xxxxxxx", "x.x.x.x", "xx...xx", ".......", "x..xxxx"].map(free);
  const spots = decorSpots(weeks, "2026-12");
  assert.deepEqual(spots.map((d) => [d.week, d.startCol]), [[1, 1], [1, 3], [1, 5], [2, 2], [3, 0], [3, 3], [3, 6], [4, 1]]);
  assert.deepEqual(spots.map((d) => isCharacter(d.kind)), [false, false, false, true, true, true, false, true]);
  assert.deepEqual(decorSpots(weeks, "2026-12"), spots);
  assert.deepEqual(decorSpots([free("xxxxxxx")], "2026-12"), []);
  assert.equal(decorSpots(Array.from({ length: 6 }, () => free(".......")), "2026-12").length, 10);
});

check("소품: 어느 달이든 같은 캐릭터가 두 번 나오지 않고, 호랑이와 까치는 함께 나오지 않는다", () => {
  const empty = Array.from({ length: 5 }, () => free("......."));
  for (let m = 1; m <= 12; m++) {
    const friends = decorSpots(empty, `2026-${String(m).padStart(2, "0")}`).map((d) => d.kind).filter(isCharacter);
    assert.ok(friends.length >= 3, `${m}월`);
    assert.equal(new Set(friends).size, friends.length, `${m}월`);
    assert.ok(!(friends.includes("tiger") && friends.includes("magpie")), `${m}월`);
  }
});

// ---- mock ----
check("mock 11월: 10권인 날이 있고, 쪽수 없는 기록이 있음", () => {
  const nov = buildMockMonth("2026-11", "2026-12-02");
  assert.ok(nov.days.some((d) => d.spines.length === 10));
  assert.ok(nov.days.every((d) => d.spines.length <= 10));
  assert.ok(nov.days.some((d) => d.spines.some((s) => s.pagesRead === null)));
});

check("mock 이어 읽기 플래그: 달 경계도 계산", () => {
  const nov = buildMockMonth("2026-11", "2026-12-02");
  const nov1 = nov.days.find((d) => d.date === "2026-11-01")!;
  assert.equal(nov1.spines.find((s) => s.userBookId === 1)!.continuesFromPrevDay, true); // 10/31
  assert.equal(nov1.spines.find((s) => s.userBookId === 2)!.continuesFromPrevDay, false);
  const nov30 = nov.days.find((d) => d.date === "2026-11-30")!;
  assert.equal(nov30.spines.find((s) => s.userBookId === 4)!.continuesToNextDay, true); // 12/1
});

check("mock 11월 17일: 하루 10권이면 3권 보이고 +7", () => {
  const day = buildMockMonth("2026-11", "2026-12-02").days.find((d) => d.date === "2026-11-17")!;
  const { shown, hidden } = dayBooks(day.spines.map((spine) => daySpine(spine.spineUrl, undefined)), CELL);
  assert.deepEqual([shown.length, hidden], [3, 7]);
});

check("mock: 미래 날짜 기록은 넣지 않음", () => {
  const dec = buildMockMonth("2026-12", "2026-12-01");
  assert.deepEqual(dec.days.map((d) => d.date), ["2026-12-01"]);
  assert.equal(dec.days[0].spines.every((s) => !s.continuesToNextDay), true);
});

check("mock 9월: 기록 없음", () => {
  assert.equal(buildMockMonth("2026-09", "2026-12-02").days.length, 0);
});

check("쪽수 → 분량 단계: 서버 CalendarQueryService.heightLevel과 같은 규칙 (#60)", () => {
  assert.equal(heightLevelOf(null), 2);
  assert.equal(heightLevelOf(0), 2);
  assert.equal(heightLevelOf(-5), 2);
  assert.equal(heightLevelOf(1), 1);
  assert.equal(heightLevelOf(200), 1);
  assert.equal(heightLevelOf(201), 2);
  assert.equal(heightLevelOf(350), 2);
  assert.equal(heightLevelOf(351), 3);
  assert.equal(heightLevelOf(500), 3);
  assert.equal(heightLevelOf(501), 4);
  assert.equal(spineHeight(heightLevelOf(239)), 42);
});

// ---- 월간 책장 요약·펼쳐둔 책 카드 (#75) ----
const msp = (userBookId: number, cycleNo: number, color = "spine-1") => ({ userBookId, cycleNo, color });

check("요약: 같은 책을 여러 날 읽으면 1권, 기록한 날은 날 수", () => {
  const days = [
    { date: "2026-12-01", spines: [msp(1, 1), msp(2, 1)] },
    { date: "2026-12-02", spines: [msp(1, 1)] },
    { date: "2026-12-03", spines: [msp(2, 1)] },
  ];
  assert.deepEqual(monthSummary(days), { recordDays: 3, bookCount: 2 });
});

check("요약: 같은 책 1회독·2회독이 같은 달에 있어도 1권 (서로 다른 책 수)", () => {
  const days = [
    { date: "2026-12-01", spines: [msp(7, 1)] },
    { date: "2026-12-04", spines: [msp(7, 1), msp(7, 2)] },
    { date: "2026-12-05", spines: [msp(7, 2)] },
  ];
  assert.deepEqual(monthSummary(days), { recordDays: 3, bookCount: 1 });
});

check("요약: 기록 없는 달은 0일 0권", () => {
  assert.deepEqual(monthSummary([]), { recordDays: 0, bookCount: 0 });
});

check("요약 문구: 이번 달·지난 달·기록 없음·다음 달 (합니다체)", () => {
  assert.deepEqual(summaryLine("2026-12", "2026-12", { recordDays: 14, bookCount: 6 }), {
    kind: "count",
    label: "이번 달",
    days: "14일",
    books: "6권",
  });
  assert.deepEqual(summaryLine("2026-11", "2026-12", { recordDays: 3, bookCount: 1 }), {
    kind: "count",
    label: "11월에는",
    days: "3일",
    books: "1권",
  });
  assert.deepEqual(summaryLine("2026-12", "2026-12", { recordDays: 0, bookCount: 0 }), {
    kind: "text",
    text: "이번 달에는 아직 기록이 없습니다.",
  });
  assert.deepEqual(summaryLine("2026-09", "2026-12", { recordDays: 0, bookCount: 0 }), {
    kind: "text",
    text: "9월에는 기록이 없습니다.",
  });
  assert.deepEqual(summaryLine("2027-01", "2026-12", { recordDays: 0, bookCount: 0 }), {
    kind: "text",
    text: "아직 오지 않은 달입니다.",
  });
});

// ---- 하루 기록 없이 완독한 책 흩어 꽂기 (#157) ----
const march = Array.from({ length: 31 }, (_, i) => `2026-03-${String(i + 1).padStart(2, "0")}`);
const finishedIn = (ids: number[]) => ids.map((userBookId) => ({ userBookId, finishedAt: "2026-03-01", finishedPrecision: "MONTH" as const }));
const placeOf = (placed: Map<string, { userBookId: number }[]>) =>
  new Map([...placed].flatMap(([date, books]) => books.map((b) => [b.userBookId, date] as const)));

check("흩어 꽂기: 몇 권이든 빠지거나 겹치지 않고, 정해 준 날짜(오늘까지)에만 꽂는다", () => {
  for (const until of [1, 10, 31]) {
    for (const n of [0, 1, 5, 31, 80, 150]) {
      const dates = march.slice(0, until);
      const placed = scatterBooks(dates, new Map(), finishedIn(Array.from({ length: n }, (_, i) => i + 1)));
      assert.deepEqual([...placed.values()].flat().map((b) => b.userBookId).sort((a, b) => a - b), Array.from({ length: n }, (_, i) => i + 1));
      assert.ok([...placed.keys()].every((d) => dates.includes(d)));
      const counts = dates.map((d) => placed.get(d)?.length ?? 0);
      assert.ok(Math.max(...counts) - Math.min(...counts) <= 1, "고르게");
    }
  }
  assert.equal(scatterBooks([], new Map(), finishedIn([1])).size, 0, "꽂을 날짜가 없는 달");
});

check("흩어 꽂기: 하루 기록이 있는 날을 피해 빈 날부터, 1일에 몰리지 않는다", () => {
  const logged = new Map(march.slice(0, 20).map((d) => [d, 1]));
  const placed = scatterBooks(march, logged, finishedIn([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]));
  assert.ok([...placed.keys()].every((d) => !logged.has(d)));
  const alone = new Set(Array.from({ length: 100 }, (_, i) => [...scatterBooks(march, new Map(), finishedIn([i + 1])).keys()][0]));
  assert.ok(alone.size >= 20, `책마다 다른 날에 (${alone.size}가지)`);
});

check("흩어 꽂기: 다시 열어도 같은 자리, 새 책을 등록해도 먼저 꽂힌 책은 그대로, 받은 순서와 상관없다", () => {
  const before = placeOf(scatterBooks(march, new Map(), finishedIn([3, 7, 12])));
  assert.deepEqual(placeOf(scatterBooks(march, new Map(), finishedIn([12, 3, 7]))), before);
  const after = placeOf(scatterBooks(march, new Map(), finishedIn([3, 7, 12, 40, 41])));
  for (const [id, date] of before) assert.equal(after.get(id), date);
});

check("흩어 꽂기: 완독한 날짜를 아는 책은 기록이 있는 날이어도 그날에", () => {
  const known = { userBookId: 99, finishedAt: "2026-03-14", finishedPrecision: "DAY" as const };
  const placed = scatterBooks(march, new Map([["2026-03-14", 2]]), [...finishedIn([1, 2]), known]);
  assert.deepEqual(placed.get("2026-03-14"), [known]);
});

check("요약 문구(#157): 하루 기록 없이 완독만 있는 달은 완독 권수, 하루 기록이 있으면 그대로", () => {
  const none = { recordDays: 0, bookCount: 0 };
  assert.deepEqual(summaryLine("2026-03", "2026-12", none, 2), { kind: "text", text: "3월에는 2권을 완독했습니다." });
  assert.deepEqual(summaryLine("2026-12", "2026-12", none, 1), { kind: "text", text: "이번 달에는 1권을 완독했습니다." });
  assert.equal(summaryLine("2026-03", "2026-12", { recordDays: 3, bookCount: 1 }, 2).kind, "count");
  assert.deepEqual(summaryLine("2027-01", "2026-12", none, 0), { kind: "text", text: "아직 오지 않은 달입니다." });
});

check("펼쳐둔 책 카드: 4권까지 보이고 나머지는 +N권", () => {
  const ten = Array.from({ length: 10 }, (_, i) => i + 1);
  assert.deepEqual(readingPreview(ten), { shown: [1, 2, 3, 4], more: 6 });
  assert.deepEqual(readingPreview([1, 2, 3, 4, 5]), { shown: [1, 2, 3, 4], more: 1 });
  assert.deepEqual(readingPreview([1, 2, 3, 4]), { shown: [1, 2, 3, 4], more: 0 });
  assert.deepEqual(readingPreview([1, 2]), { shown: [1, 2], more: 0 });
  assert.deepEqual(readingPreview([]), { shown: [], more: 0 });
});

check("작은 책등 색: 이번 달 달력에 같은 책이 있으면 그 색, 없으면 기본 규칙", () => {
  const days = [
    { date: "2026-12-01", spines: [msp(3, 1, "spine-5")] },
    { date: "2026-12-02", spines: [msp(4, 2, "spine-2")] },
  ];
  assert.equal(miniSpineColor(3, days), "spine-5");
  assert.equal(miniSpineColor(4, days), "spine-2");
  // 달력에 없으면 지금 규칙(userBookId를 6색에 나눔): 9 → spine-4
  assert.equal(miniSpineColor(9, days), "spine-4");
  assert.equal(miniSpineColor(9, []), "spine-4");
});

console.log(`\n${passed}개 확인 통과`);
