/**
 * 빠른 등록 달 계산 확인 스크립트 (테스트 도구 없이 Node 내장 assert만 사용)
 * 실행: cd frontend && node scripts/check-quick-done.ts
 * 실패하면 assert 에러로 종료 코드 1이 된다.
 */
import assert from "node:assert/strict";
import {
  addedNotice,
  addedSummary,
  finishedLabel,
  monthLabel,
  quickAddState,
  quickAddStateText,
  recentShelfBooks,
  searchCountLine,
  selectableMonths,
  somedayLabel,
} from "../src/shelf/quickDone.ts";
import { todayKst } from "../src/shelf/date.ts";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  passed++;
  console.log(`ok - ${name}`);
}

check("12월이면 1월~12월 12개", () => {
  const months = selectableMonths("2026-12-03");
  assert.equal(months.length, 12);
  assert.equal(months[0], "2026-01");
  assert.equal(months[11], "2026-12");
});

check("1월이면 1월 하나", () => {
  assert.deepEqual(selectableMonths("2026-01-15"), ["2026-01"]);
});

check("3월 말이면 1~3월, 미래 달 없음", () => {
  assert.deepEqual(selectableMonths("2026-03-31"), ["2026-01", "2026-02", "2026-03"]);
});

check("해가 바뀌면 새해 1월부터", () => {
  assert.deepEqual(selectableMonths("2027-02-01"), ["2027-01", "2027-02"]);
});

check("KST 기준: UTC 2026-12-31 15:00은 KST 2027-01-01이라 2027년 1월만", () => {
  assert.deepEqual(selectableMonths(todayKst(new Date("2026-12-31T15:00:00Z"))), ["2027-01"]);
  assert.equal(selectableMonths(todayKst(new Date("2026-12-31T14:59:59Z"))).length, 12);
});

check("지난 해(#119): 열두 달 모두. 올해·연도 생략은 이번 달까지", () => {
  const past = selectableMonths("2027-01-01", 2026);
  assert.equal(past.length, 12);
  assert.equal(past[0], "2026-01");
  assert.equal(past[11], "2026-12");
  assert.deepEqual(selectableMonths("2027-01-01", 2027), ["2027-01"]);
});

check("달 이름", () => {
  assert.equal(monthLabel("2026-03"), "3월");
  assert.equal(monthLabel("2026-12"), "12월");
});

check("달 모름 이름", () => {
  assert.equal(somedayLabel("2026"), "2026 언젠가");
});

check("완독 시점 표시: YEAR는 1월 1일로 보이지 않는다", () => {
  assert.equal(finishedLabel("2026-03-14", "DAY"), "2026-03-14");
  assert.equal(finishedLabel("2026-03-01", "MONTH"), "2026-03");
  assert.equal(finishedLabel("2026-01-01", "YEAR"), "2026");
  assert.equal(finishedLabel("2026-11-15", null), "2026-11-15");
});

// 탭 한 번 꽂기 (#56): 결과 행 버튼 상태. 우선순위 꽂음 > 꽂는 중 > 달 없음 > 꽂기 가능
const none = new Set<number>();

check("탭 한 번 꽂기: 달이 없으면 needs-pick (지금처럼 책 선택 → 달 선택)", () => {
  assert.equal(quickAddState(1, false, none, none), "needs-pick");
});

check("탭 한 번 꽂기: 달이 있고 처음 보는 책이면 ready", () => {
  assert.equal(quickAddState(1, true, none, none), "ready");
});

check("탭 한 번 꽂기: 꽂는 중이면 pending (같은 책 두 번 꽂기 방지)", () => {
  assert.equal(quickAddState(1, true, new Set([1]), none), "pending");
});

check("탭 한 번 꽂기: 이번 방문에 꽂은 책이면 added", () => {
  assert.equal(quickAddState(1, true, none, new Set([1])), "added");
});

check("탭 한 번 꽂기: 꽂은 책은 달이 없거나 꽂는 중이어도 added", () => {
  assert.equal(quickAddState(1, false, none, new Set([1])), "added");
  assert.equal(quickAddState(1, true, new Set([1]), new Set([1])), "added");
});

check("탭 한 번 꽂기: 다른 책이 꽂는 중이거나 꽂혔어도 이 책은 ready", () => {
  assert.equal(quickAddState(1, true, new Set([2]), new Set([3])), "ready");
});

check("N권 꽂음 문구: 0권이면 숨김(null)", () => {
  assert.equal(addedSummary(0), null);
  assert.equal(addedSummary(1), "1권 꽂음");
  assert.equal(addedSummary(3), "3권 꽂음");
});

// 시안 맞추기 (#60)
check("검색 결과 줄: 걸러진 뒤 권수 + 달력·굿즈 안내 (합니다체)", () => {
  assert.equal(searchCountLine(2), "검색 결과 2권 · 달력·굿즈는 자동으로 빠집니다");
  assert.equal(searchCountLine(0), "검색 결과 0권 · 달력·굿즈는 자동으로 빠집니다");
});

check("결과 카드 오른쪽 상태 글자", () => {
  assert.equal(quickAddStateText("needs-pick"), "선택");
  assert.equal(quickAddStateText("ready"), "꽂기");
  assert.equal(quickAddStateText("pending"), "꽂는 중…");
  assert.equal(quickAddStateText("added"), "꽂았습니다");
});

check("꽂은 뒤 알림: 위시리스트에서 옮겼으면 한 문장 더", () => {
  assert.equal(addedNotice("3월", false), "3월에 꽂았습니다.");
  assert.equal(addedNotice("3월", true), "3월에 꽂았습니다. 위시리스트에서 옮겼습니다.");
  assert.equal(addedNotice("2026 언젠가", true), "2026 언젠가에 꽂았습니다. 위시리스트에서 옮겼습니다.");
});

check("방금 꽂은 책 선반: 최신순 목록을 꽂은 순서(오래된 것 왼쪽)로 뒤집는다", () => {
  assert.deepEqual(recentShelfBooks(["c", "b", "a"], 3), ["a", "b", "c"]);
});

check("방금 꽂은 책 선반: 다 못 꽂으면 가장 최근 책만 남긴다", () => {
  assert.deepEqual(recentShelfBooks(["e", "d", "c", "b", "a"], 2), ["d", "e"]);
  assert.deepEqual(recentShelfBooks(["b", "a"], 0), []);
  assert.deepEqual(recentShelfBooks([], 5), []);
});

console.log(`\n${passed}개 통과`);
