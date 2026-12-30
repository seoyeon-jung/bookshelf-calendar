/**
 * 바텀 시트 화면 함수 확인 스크립트 (#61, 테스트 도구 없이 Node 내장 assert만 사용)
 * 실행: cd frontend && node scripts/check-sheet.ts
 * 실패하면 assert 에러로 종료 코드 1이 된다.
 */
import assert from "node:assert/strict";
import { dayTitle, finishedSheetTitle, isBackdropTap,
  keyboardInset, readingNowLine, yearSheetTitle } from "../src/shelf/sheet.ts";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  passed++;
  console.log(`ok - ${name}`);
}

check("펼쳐둔 책 줄: 3권이면 '펼쳐둔 책 3/10권', 스크린리더 이름은 '10권 중 3권, 목록 열기'", () => {
  const line = readingNowLine(3, 10);
  assert.equal(line.text, "펼쳐둔 책 3/10권");
  assert.equal(line.label, "펼쳐둔 책 10권 중 3권, 목록 열기");
});

check("펼쳐둔 책 줄: 0권도 줄을 보여 준다, 10권(최대)", () => {
  assert.equal(readingNowLine(0, 10).text, "펼쳐둔 책 0/10권");
  assert.equal(readingNowLine(0, 10).label, "펼쳐둔 책 10권 중 0권, 목록 열기");
  assert.equal(readingNowLine(10, 10).text, "펼쳐둔 책 10/10권");
});

check("날짜 시트 제목: '12월 5일 (토)', 일요일, 연도 경계", () => {
  assert.equal(dayTitle("2026-12-05"), "12월 5일 (토)");
  assert.equal(dayTitle("2026-11-01"), "11월 1일 (일)");
  assert.equal(dayTitle("2027-01-01"), "1월 1일 (금)");
});

check("연간 선반 시트 제목: 달은 'N월', 달 모름은 '2026 완독'", () => {
  assert.equal(yearSheetTitle(3, 2026), "3월");
  assert.equal(yearSheetTitle(12, 2026), "12월");
  assert.equal(yearSheetTitle("someday", 2026), "2026 완독");
  assert.equal(yearSheetTitle("someday", 2027), "2027 완독");
});

check("이달에 완독한 책 시트 제목(#157): 앞의 0 없이 '3월에 완독한 책'", () => {
  assert.equal(finishedSheetTitle("2026-03"), "3월에 완독한 책");
  assert.equal(finishedSheetTitle("2026-12"), "12월에 완독한 책");
});

check("배경 탭: 누른 곳과 뗀 곳이 모두 배경 레이어일 때만 닫는다", () => {
  const layer = { name: "layer" };
  const inside = { name: "sheet" };
  assert.equal(isBackdropTap(layer, layer, layer), true);
  // 시트 안에서 눌러 배경에서 뗌 (글자 드래그 등): 닫지 않는다
  assert.equal(isBackdropTap(inside, layer, layer), false);
  // 배경에서 눌러 시트 안에서 뗌: 닫지 않는다
  assert.equal(isBackdropTap(layer, inside, layer), false);
  assert.equal(isBackdropTap(inside, inside, layer), false);
  // pointerdown을 못 받았으면(null) 닫지 않는다
  assert.equal(isBackdropTap(null, layer, layer), false);
});

check("키패드가 가린 높이(#109): 확대 중이거나 주소창만큼 작은 차이는 0", () => {
  assert.equal(keyboardInset(844, { height: 844, offsetTop: 0, scale: 1 }), 0);
  assert.equal(keyboardInset(844, { height: 508, offsetTop: 0, scale: 1 }), 336);
  assert.equal(keyboardInset(844, { height: 508, offsetTop: 100, scale: 1 }), 236);
  assert.equal(keyboardInset(844, { height: 788, offsetTop: 0, scale: 1 }), 0);
  assert.equal(keyboardInset(844, { height: 422, offsetTop: 0, scale: 2 }), 0);
});

console.log(`\n${passed}개 확인 통과`);
