/**
 * 하루 기록 입력 계산 확인 스크립트 (테스트 도구 없이 Node 내장 assert만 사용)
 * 실행: cd frontend && node scripts/check-log-form.ts
 * 실패하면 assert 에러로 종료 코드 1이 된다.
 */
import assert from "node:assert/strict";
import {
  MEMO_MAX,
  orderLoggableBooks,
  parsePageInput,
  parseReadDateParam,
  splitResults,
  validateLogDraft,
} from "../src/shelf/logForm.ts";
import { todayKst } from "../src/shelf/date.ts";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  passed++;
  console.log(`ok - ${name}`);
}

const TODAY = "2026-12-04";

// 날짜 파라미터 (?date=)

check("과거 날짜는 그대로", () => {
  assert.equal(parseReadDateParam("2026-12-01", TODAY), "2026-12-01");
  assert.equal(parseReadDateParam("2025-02-28", TODAY), "2025-02-28");
});

check("오늘은 그대로", () => {
  assert.equal(parseReadDateParam(TODAY, TODAY), TODAY);
});

check("미래 날짜는 null", () => {
  assert.equal(parseReadDateParam("2026-12-05", TODAY), null);
  assert.equal(parseReadDateParam("2027-01-01", TODAY), null);
});

check("없는 날짜·형식 오류·빈 값은 null", () => {
  assert.equal(parseReadDateParam("2026-02-30", TODAY), null);
  assert.equal(parseReadDateParam("2026-13-01", TODAY), null);
  assert.equal(parseReadDateParam("2026-1-5", TODAY), null);
  assert.equal(parseReadDateParam("2026-12-01x", TODAY), null);
  assert.equal(parseReadDateParam("abc", TODAY), null);
  assert.equal(parseReadDateParam("", TODAY), null);
  assert.equal(parseReadDateParam(null, TODAY), null);
});

check("윤년 2월 29일은 허용, 평년은 null", () => {
  assert.equal(parseReadDateParam("2024-02-29", TODAY), "2024-02-29");
  assert.equal(parseReadDateParam("2025-02-29", TODAY), null);
});

check("KST 경계: UTC 2026-12-04 15:00은 KST 12-05라 12-05 허용", () => {
  const today = todayKst(new Date("2026-12-04T15:00:00Z"));
  assert.equal(today, "2026-12-05");
  assert.equal(parseReadDateParam("2026-12-05", today), "2026-12-05");
  assert.equal(parseReadDateParam("2026-12-05", todayKst(new Date("2026-12-04T14:59:59Z"))), null);
});

// 쪽수 입력

check("빈 칸·공백은 null (입력 안 함)", () => {
  assert.equal(parsePageInput(""), null);
  assert.equal(parsePageInput("   "), null);
});

check("1 이상 정수는 숫자, 앞뒤 공백 허용", () => {
  assert.equal(parsePageInput("12"), 12);
  assert.equal(parsePageInput(" 1 "), 1);
});

check("0·음수·소수·글자·정수 범위 초과는 오류(undefined)", () => {
  assert.equal(parsePageInput("0"), undefined);
  assert.equal(parsePageInput("-3"), undefined);
  assert.equal(parsePageInput("1.5"), undefined);
  assert.equal(parsePageInput("1e2"), undefined);
  assert.equal(parsePageInput("abc"), undefined);
  assert.equal(parsePageInput("2147483648"), undefined);
  assert.equal(parsePageInput("2147483647"), 2147483647);
});

// 쪽수·메모 검증 (서버 CreateLogRequest와 같은 기준)

const draft = (startPage = "", endPage = "", memo = "") => ({ startPage, endPage, memo });

check("모두 비면 통과, 전부 null", () => {
  assert.deepEqual(validateLogDraft(draft()), {
    ok: true,
    content: { startPage: null, endPage: null, memo: null },
  });
});

check("시작만, 끝만 있어도 통과", () => {
  assert.deepEqual(validateLogDraft(draft("10")), {
    ok: true,
    content: { startPage: 10, endPage: null, memo: null },
  });
  assert.deepEqual(validateLogDraft(draft("", "20")), {
    ok: true,
    content: { startPage: null, endPage: 20, memo: null },
  });
});

check("시작 = 끝은 통과, 시작 > 끝은 PAGE_RANGE", () => {
  assert.equal(validateLogDraft(draft("10", "10")).ok, true);
  assert.deepEqual(validateLogDraft(draft("11", "10")), { ok: false, error: "PAGE_RANGE" });
});

check("잘못된 쪽수는 어느 칸인지 알려 준다", () => {
  assert.deepEqual(validateLogDraft(draft("0", "10")), { ok: false, error: "START_PAGE" });
  assert.deepEqual(validateLogDraft(draft("1", "x")), { ok: false, error: "END_PAGE" });
});

check("메모 1000자는 통과, 1001자는 MEMO_TOO_LONG", () => {
  assert.equal(MEMO_MAX, 1000);
  assert.equal(validateLogDraft(draft("", "", "가".repeat(1000))).ok, true);
  assert.deepEqual(validateLogDraft(draft("", "", "가".repeat(1001))), {
    ok: false,
    error: "MEMO_TOO_LONG",
  });
});

check("메모 길이는 UTF-16 단위 (서버 Java 기준과 같게): 이모지 1개 = 2", () => {
  // 이모지 500개 = 1000 단위 → 통과, 하나 더 + 글자 하나 = 1001 → 오류
  assert.equal(validateLogDraft(draft("", "", "😀".repeat(500))).ok, true);
  assert.equal(validateLogDraft(draft("", "", "😀".repeat(500) + "a")).ok, false);
});

check("공백뿐인 메모는 null, 내용이 있으면 그대로 (앞뒤 공백 포함)", () => {
  const blank = validateLogDraft(draft("", "", "  \n "));
  assert.equal(blank.ok && blank.content.memo, null);
  const memo = validateLogDraft(draft("", "", " 좋았다 "));
  assert.equal(memo.ok && memo.content.memo, " 좋았다 ");
});

// 책 목록 순서

check("READING 먼저, PAUSED 뒤, 각 묶음 안의 순서는 유지", () => {
  const reading = [{ userBookId: 1 }, { userBookId: 2 }];
  const paused = [{ userBookId: 3 }];
  assert.deepEqual(
    orderLoggableBooks(reading, paused).map((b) => b.userBookId),
    [1, 2, 3],
  );
  assert.deepEqual(orderLoggableBooks(undefined, paused).map((b) => b.userBookId), [3]);
  assert.deepEqual(orderLoggableBooks(reading, undefined).map((b) => b.userBookId), [1, 2]);
});

check("두 목록에 같은 id가 있으면 한 번만 (상태가 바뀌는 사이 조회된 경우)", () => {
  assert.deepEqual(
    orderLoggableBooks([{ userBookId: 1 }], [{ userBookId: 1 }, { userBookId: 2 }]).map(
      (b) => b.userBookId,
    ),
    [1, 2],
  );
});

// 여러 권 결과 나누기

check("모두 성공", () => {
  const r = splitResults([
    { userBookId: 1, ok: true },
    { userBookId: 2, ok: true },
  ]);
  assert.deepEqual(r.succeeded, [1, 2]);
  assert.deepEqual(r.failed, []);
});

check("모두 실패", () => {
  const e = new Error("x");
  const r = splitResults([
    { userBookId: 1, ok: false, error: e },
    { userBookId: 2, ok: false, error: e },
  ]);
  assert.deepEqual(r.succeeded, []);
  assert.deepEqual(
    r.failed.map((f) => f.userBookId),
    [1, 2],
  );
});

check("일부 실패: 실패한 id와 오류만 남는다", () => {
  const e = new Error("dup");
  const r = splitResults([
    { userBookId: 1, ok: true },
    { userBookId: 2, ok: false, error: e },
    { userBookId: 3, ok: true },
  ]);
  assert.deepEqual(r.succeeded, [1, 3]);
  assert.equal(r.failed.length, 1);
  assert.equal(r.failed[0].userBookId, 2);
  assert.equal(r.failed[0].error, e);
});

console.log(`\n${passed}개 확인 통과`);
