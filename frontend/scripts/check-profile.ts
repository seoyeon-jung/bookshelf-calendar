/**
 * 프로필 계산 확인 스크립트 (#111)
 * 실행: cd frontend && node scripts/check-profile.ts
 */
import assert from "node:assert/strict";
import { parseFolded } from "../src/shelf/library.ts";
import { DECOR_SIZE, isCharacter, type DecorKind } from "../src/shelf/decor.ts";
import { AVATARS, avatarKind, monthAvatar } from "../src/shelf/theme.ts";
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

check("프로필 캐릭터 (#146): 고르지 않으면 이번 달의 띠 동물, 고르면 달이 바뀌어도 그대로", () => {
  assert.equal(avatarKind(null, "2026-12-25"), "pig");
  assert.equal(avatarKind(null, "2027-01-01"), "rat");
  assert.equal(avatarKind("HAETAE", "2026-12-25"), "haetae");
  assert.equal(monthAvatar("2026-03-01"), "TIGER");
  // 달마다 바뀌는 것을 끄면 보이던 그림 그대로 고정된다
  for (let m = 1; m <= 12; m++) {
    const day = `2026-${String(m).padStart(2, "0")}-01`;
    assert.equal(avatarKind(monthAvatar(day), day), avatarKind(null, day));
  }
});

check("고를 수 있는 캐릭터 = 그림이 있는 캐릭터 전부, 서버 이름은 그림 이름의 대문자", () => {
  const characters = (Object.keys(DECOR_SIZE) as DecorKind[]).filter(isCharacter);
  assert.deepEqual(AVATARS.map((a) => a.kind), characters);
  for (const { key, kind } of AVATARS) assert.equal(key, kind.toUpperCase());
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

check("서재 요약: 상태별로 세고, 읽고 싶은 책은 그 칸을 펼쳐서 연다", () => {
  const stats = libraryStats([{ status: "READING" }, { status: "READING" }, { status: "WISH" }, { status: "DONE" }]);
  assert.deepEqual(values(stats), ["2권", "0권", "1권"]);
  const tabs = stats.map((s) => new URL(s.to, "http://x").searchParams.get("tab"));
  assert.deepEqual(tabs, [null, null, "wish"]);
  // 서재가 아는 값인지 (모르면 닫힌 채로 열린다)
  assert.equal(parseFolded(tabs[2]), "wish");
});

console.log(`\n${passed}개 통과`);
