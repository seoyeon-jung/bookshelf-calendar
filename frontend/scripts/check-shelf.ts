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
import { heightLevelOf, spineColorVar, spineHeight, spineInkVar, spineWidth } from "../src/shelf/spineSize.ts";
import { weekRibbons, type RibbonCell } from "../src/shelf/ribbons.ts";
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
check("두께: clamp(3, round(2 + 쪽수/8), 12)", () => {
  assert.equal(spineWidth(0, 2), 3);
  assert.equal(spineWidth(10, 2), 3);
  assert.equal(spineWidth(40, 2), 7);
  assert.equal(spineWidth(80, 2), 12);
  assert.equal(spineWidth(500, 2), 12);
});

check("쪽수 없음: 단계별 기본 두께 5/6/8/10", () => {
  assert.deepEqual([1, 2, 3, 4].map((l) => spineWidth(null, l)), [5, 6, 8, 10]);
});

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

// ---- 색 실 ----
const sp = (id: number, from: boolean, to: boolean, cycleNo = 1) => ({
  userBookId: id,
  cycleNo,
  color: `spine-${id}`,
  continuesFromPrevDay: from,
  continuesToNextDay: to,
});
const cell = (...spines: ReturnType<typeof sp>[]): RibbonCell => ({ inMonth: true, spines });
const empty = (): RibbonCell => ({ inMonth: true, spines: [] });

check("색 실: 하루만 읽은 책은 없음", () => {
  const r = weekRibbons([cell(sp(1, false, false)), empty(), empty(), empty(), empty(), empty(), empty()]);
  assert.equal(r.ribbons.length, 0);
  assert.equal(r.laneCount, 0);
});

check("색 실: 겹치는 구간은 줄을 나눔", () => {
  const r = weekRibbons([
    cell(sp(1, false, true), sp(2, false, true)),
    cell(sp(1, true, true), sp(2, true, true)),
    cell(sp(1, true, false), sp(2, true, false)),
    empty(),
    cell(sp(3, false, true)),
    cell(sp(3, true, false)),
    empty(),
  ]);
  assert.deepEqual(
    r.ribbons.map((x) => [x.userBookId, x.startCol, x.span, x.lane]),
    [[1, 0, 3, 0], [2, 0, 3, 1], [3, 4, 2, 0]],
  );
  assert.equal(r.laneCount, 2);
});

check("색 실: 주 경계에서 끊김 (일요일 칸은 전날과 이어져도 새로 시작)", () => {
  const r = weekRibbons([
    cell(sp(1, true, true)),
    cell(sp(1, true, false)),
    empty(), empty(), empty(), empty(),
    cell(sp(2, false, true)), // 토요일, 다음 날은 다음 주
  ]);
  assert.deepEqual(r.ribbons.map((x) => [x.userBookId, x.startCol, x.span]), [[1, 0, 2]]);
});

check("색 실: 이웃 달 칸에서 끊김", () => {
  const r = weekRibbons([
    { inMonth: false, spines: [] },
    cell(sp(1, true, true)),
    { inMonth: false, spines: [] },
    empty(), empty(), empty(), empty(),
  ]);
  assert.equal(r.ribbons.length, 0);
});

check("색 실: 재독한 날 회독 1·2가 같은 칸에 있어도 회독별로 따로 이음 (칸 안 순서와 무관)", () => {
  const r = weekRibbons([
    cell(sp(1, false, true, 1)),
    // 회독 1을 끝낸 날 바로 회독 2 시작. 회독 2를 먼저 넣어 책 id만 보면 회독 1 실이 셋째 칸까지 늘어나는 경우
    cell(sp(1, false, true, 2), sp(1, true, false, 1)),
    cell(sp(1, true, false, 2)),
    empty(), empty(), empty(), empty(),
  ]);
  assert.deepEqual(
    r.ribbons.map((x) => [x.cycleNo, x.startCol, x.span, x.lane]),
    [[1, 0, 2, 0], [2, 1, 2, 1]],
  );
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

check("mock 11월 1주: 겹치는 색 실 2줄", () => {
  const nov = buildMockMonth("2026-11", "2026-12-02");
  const week1 = monthGrid("2026-11").slice(0, 7).map((c) => ({
    inMonth: c.inMonth,
    spines: nov.days.find((d) => d.date === c.date)?.spines ?? [],
  }));
  const r = weekRibbons(week1);
  assert.ok(r.laneCount >= 2);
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
