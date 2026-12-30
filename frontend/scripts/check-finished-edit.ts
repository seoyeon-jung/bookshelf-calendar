/**
 * 완독한 날 고치기·읽은 날 추가 입력 계산 확인 스크립트 (#159)
 * 실행: cd frontend && node scripts/check-finished-edit.ts
 */
import assert from "node:assert/strict";
import {
  dateEditErrorText,
  draftFromFinished,
  finishedChangedText,
  finishedMonths,
  finishedValue,
  finishedYears,
  latestReadDate,
} from "../src/shelf/finishedEdit.ts";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  passed++;
  console.log(`ok - ${name}`);
}
const TODAY = "2026-12-30";

check("초기값: 달만·해만 아는 완독의 저장용 1일을 날짜로 채우지 않는다", () => {
  assert.deepEqual(draftFromFinished("2026-03-14", "DAY"), { precision: "DAY", date: "2026-03-14", year: "2026", month: "03" });
  assert.deepEqual(draftFromFinished("2026-03-01", "MONTH"), { precision: "MONTH", date: "", year: "2026", month: "03" });
  assert.deepEqual(draftFromFinished("2026-01-01", "YEAR"), { precision: "YEAR", date: "", year: "2026", month: "" });
});

check("보낼 값: 고른 것 하나만, 덜 골랐거나 미래면 null", () => {
  const draft = { date: "2026-03-14", year: "2026", month: "03" };
  assert.deepEqual(finishedValue({ ...draft, precision: "DAY" }, TODAY), { finishedDate: "2026-03-14" });
  assert.deepEqual(finishedValue({ ...draft, precision: "MONTH" }, TODAY), { finishedMonth: "2026-03" });
  assert.deepEqual(finishedValue({ ...draft, precision: "YEAR" }, TODAY), { finishedYear: 2026 });
  assert.deepEqual(finishedValue({ ...draft, precision: "DAY", date: TODAY }, TODAY), { finishedDate: TODAY });
  assert.equal(finishedValue({ ...draft, precision: "DAY", date: "" }, TODAY), null);
  assert.equal(finishedValue({ ...draft, precision: "DAY", date: "2026-12-31" }, TODAY), null);
  assert.equal(finishedValue({ ...draft, precision: "DAY", date: "1999-12-31" }, TODAY), null);
  assert.equal(finishedValue({ ...draft, precision: "MONTH", month: "" }, TODAY), null);
  assert.equal(finishedValue({ ...draft, precision: "MONTH", month: "04" }, "2026-03-31"), null);
});

check("고를 수 있는 해와 달: 2000년부터 올해, 올해는 이번 달까지", () => {
  const years = finishedYears(TODAY);
  assert.deepEqual([years[0], years.at(-1), years.length], ["2026", "2000", 27]);
  assert.deepEqual(finishedMonths("2026", "2026-02-10"), ["01", "02"]);
  assert.equal(finishedMonths("2025", "2026-02-10").length, 12);
});

check("읽은 날 상한: 완독한 날, 그 달 말일, 그 해 마지막 날. 오늘을 넘지 않는다", () => {
  assert.equal(latestReadDate("2026-03-14", "DAY", TODAY), "2026-03-14");
  assert.equal(latestReadDate("2026-02-01", "MONTH", TODAY), "2026-02-28");
  assert.equal(latestReadDate("2026-12-01", "MONTH", TODAY), TODAY);
  assert.equal(latestReadDate("2025-01-01", "YEAR", TODAY), "2025-12-31");
  assert.equal(latestReadDate("2026-01-01", "YEAR", TODAY), TODAY);
});

check("결과 문구에 연도가 있고, 모르는 오류 코드는 공통 문구로 넘긴다", () => {
  assert.equal(finishedChangedText({ finishedDate: "2025-03-14" }), "2025년 3월 14일 완독으로 고쳤습니다.");
  assert.equal(finishedChangedText({ finishedMonth: "2025-03" }), "2025년 3월 완독으로 고쳤습니다.");
  assert.equal(finishedChangedText({ finishedYear: 2025 }), "2025년 완독으로 고쳤습니다.");
  for (const code of ["FINISH_BEFORE_LAST_LOG", "READ_DATE_AFTER_FINISH", "CYCLE_ORDER_CONFLICT", "CYCLE_NOT_FINISHED"]) {
    assert.ok(dateEditErrorText(code), code);
  }
  assert.equal(dateEditErrorText("INVALID_CSRF_TOKEN"), null);
  assert.equal(dateEditErrorText(undefined), null);
});

console.log(`\n${passed}개 확인 통과`);
