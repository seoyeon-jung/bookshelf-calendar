/**
 * 프로필 계산 확인 스크립트 (#111)
 * 실행: cd frontend && node scripts/check-profile.ts
 */
import assert from "node:assert/strict";
import { DEFAULT_TAB, parseTab } from "../src/shelf/library.ts";
import { joinedText, libraryStats, nicknameError, nicknameLength, yearStats } from "../src/shelf/profile.ts";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  passed++;
  console.log(`ok - ${name}`);
}

const summary = (over: Partial<Parameters<typeof yearStats>[0]["summary"]> = {}) => ({
  year: 2026,
  summary: { totalFinished: 0, mostReadMonths: [], mostReadCount: 0, rereadBooks: 0, ...over },
});
const values = (stats: { value: string }[]) => stats.map((s) => s.value);

check("닉네임: 앞뒤 공백을 빼고 1~20자", () => {
  assert.equal(nicknameError("책벌레"), null);
  assert.equal(nicknameError("가".repeat(20)), null);
  assert.equal(nicknameError(`  ${"가".repeat(20)}  `), null);
  for (const bad of ["", "   ", "가".repeat(21)]) assert.equal(nicknameError(bad), "닉네임은 1~20자로 적어 주세요.");
});

check("닉네임: 이모지는 서버와 같이 한 글자", () => {
  assert.equal(nicknameLength("📚책"), 2);
  assert.equal(nicknameError("📚".repeat(20)), null);
  assert.notEqual(nicknameError("📚".repeat(21)), null);
});

check("가입한 날: 앞의 0을 빼고 읽는다", () => {
  assert.equal(joinedText("2026-12-05"), "2026년 12월 5일부터 함께했습니다");
});

check("올해 요약: 0권이면 가장 많이 읽은 달은 -", () => {
  assert.deepEqual(values(yearStats(summary())), ["0권", "-", "0권"]);
});

check("올해 요약: 가장 많이 읽은 달이 하나, 둘, 셋 이상", () => {
  const month = (mostReadMonths: number[]) => yearStats(summary({ totalFinished: 9, mostReadMonths }))[1].value;
  assert.equal(month([7]), "7월");
  assert.equal(month([3, 7]), "3월·7월");
  assert.equal(month([3, 7, 11]), "3월 외 2달");
});

check("서재 요약: 상태별로 세고, 누르면 그 탭으로 간다", () => {
  const stats = libraryStats([{ status: "READING" }, { status: "READING" }, { status: "WISH" }, { status: "DONE" }]);
  assert.deepEqual(values(stats), ["2권", "0권", "1권"]);
  const tabs = stats.map((s) => new URL(s.to, "http://x").searchParams.get("tab"));
  assert.deepEqual(tabs, [null, "paused", "wish"]);
  // 서재가 아는 탭 이름인지 (모르면 완독 탭으로 열린다)
  for (const tab of tabs.slice(1)) assert.notEqual(parseTab(tab), DEFAULT_TAB);
});

console.log(`\n${passed}개 통과`);
