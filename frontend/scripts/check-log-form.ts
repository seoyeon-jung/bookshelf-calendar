/**
 * 하루 기록 입력 계산 확인 스크립트 (테스트 도구 없이 Node 내장 assert만 사용)
 * 실행: cd frontend && node scripts/check-log-form.ts
 * 실패하면 assert 에러로 종료 코드 1이 된다.
 */
import assert from "node:assert/strict";
import {
  addLogPath,
  isLoggedOn,
  logHeading,
  alreadyInShelfAction,
  alreadyInShelfMessage,
  bookPickErrorText,
  draftSummary,
  finderButtonLabel,
  finishLabel,
  isLoggableStatus,
  isSearching,
  logDraftFromLog,
  logEditErrorText,
  mergeLoggableBooks,
  resolveButtonLabel,
  logLinkLabel,
  MEMO_MAX,
  orderLoggableBooks,
  parseBookParam,
  parsePageInput,
  parseReadDateParam,
  splitResults,
  scrollBehaviorFor,
  submitLabel,
  validateLogDraft,
} from "../src/shelf/logForm.ts";
import type { SavedLogContent } from "../src/shelf/logForm.ts";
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

check("+ 버튼 주소: 책장에서 고른 지난 날만 이어 받는다 (#105)", () => {
  assert.equal(addLogPath("/", "2026-12-01", TODAY), "/add?date=2026-12-01");
  // 오늘·미래·잘못된 값·없음이면 기본값(오늘)
  for (const date of [TODAY, "2027-01-01", "2026-02-30", null]) assert.equal(addLogPath("/", date, TODAY), "/add");
  // 다른 화면의 주소에 남은 날짜는 쓰지 않는다
  assert.equal(addLogPath("/library", "2026-12-01", TODAY), "/add");
});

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

// 서재에서 넘긴 책 (?book=)

const LOGGABLE = [
  { userBookId: 7, status: "READING" },
  { userBookId: 12, status: "PAUSED" },
];

check("목록에 있는 읽는 중·멈춘 책 id는 그대로", () => {
  assert.equal(parseBookParam("7", LOGGABLE), 7);
  assert.equal(parseBookParam("12", LOGGABLE), 12);
});

check("없음·빈 값·숫자 아님은 null", () => {
  assert.equal(parseBookParam(null, LOGGABLE), null);
  assert.equal(parseBookParam("", LOGGABLE), null);
  assert.equal(parseBookParam("abc", LOGGABLE), null);
  assert.equal(parseBookParam("7a", LOGGABLE), null);
  assert.equal(parseBookParam("1.5", LOGGABLE), null);
  assert.equal(parseBookParam("7.0", LOGGABLE), null);
  assert.equal(parseBookParam("1e1", LOGGABLE), null);
  assert.equal(parseBookParam("0x7", LOGGABLE), null);
  assert.equal(parseBookParam(" 7", LOGGABLE), null);
  assert.equal(parseBookParam("7 ", LOGGABLE), null);
  assert.equal(parseBookParam("+7", LOGGABLE), null);
});

check("0·음수·안전한 정수 범위 초과는 null", () => {
  const list = [...LOGGABLE, { userBookId: 0, status: "READING" }];
  assert.equal(parseBookParam("0", list), null);
  assert.equal(parseBookParam("-7", LOGGABLE), null);
  assert.equal(parseBookParam("9007199254740993", LOGGABLE), null);
});

check("목록에 없는 id는 null (다른 사용자의 책 등)", () => {
  assert.equal(parseBookParam("8", LOGGABLE), null);
  assert.equal(parseBookParam("7", []), null);
  assert.equal(parseBookParam("7", undefined), null);
});

check("목록에 있어도 다 읽은 책·읽고 싶은 책은 null", () => {
  const list = [
    { userBookId: 3, status: "DONE" },
    { userBookId: 4, status: "WISH" },
  ];
  assert.equal(parseBookParam("3", list), null);
  assert.equal(parseBookParam("4", list), null);
});

check("앞에 0이 붙은 id는 같은 숫자로 본다", () => {
  assert.equal(parseBookParam("007", LOGGABLE), 7);
});

// 서재 카드 기록 가능 여부

check("읽는 중·멈춘 책만 기록할 수 있다", () => {
  assert.equal(isLoggableStatus("READING"), true);
  assert.equal(isLoggableStatus("PAUSED"), true);
  assert.equal(isLoggableStatus("DONE"), false);
  assert.equal(isLoggableStatus("WISH"), false);
});

check("스크린리더 이름: 제목이 있으면 '제목 오늘 기록하기', 없으면 대체 문구", () => {
  assert.equal(logLinkLabel("가짜 제목"), "가짜 제목 오늘 기록하기");
  assert.equal(logLinkLabel(null), "이 책 오늘 기록하기");
  assert.equal(logLinkLabel(""), "이 책 오늘 기록하기");
});

check("움직임 줄이기 설정이면 즉시 스크롤, 아니면 부드럽게", () => {
  assert.equal(scrollBehaviorFor(true), "auto");
  assert.equal(scrollBehaviorFor(false), "smooth");
});

// 고른 카드의 쪽수·메모 요약 (시트 다시 열기 버튼 글자)

check("적은 내용이 없으면 '쪽수·메모 적기' (공백만 적어도 없는 것)", () => {
  assert.equal(draftSummary(draft()), "쪽수·메모 적기");
  assert.equal(draftSummary(draft("  ", " ", "   ")), "쪽수·메모 적기");
});

check("시작·끝 쪽과 메모가 있으면 '12~40쪽 · 메모 있음'", () => {
  assert.equal(draftSummary(draft("12", "40", "좋았다")), "12~40쪽 · 메모 있음");
});

check("쪽만 있으면 쪽만: 둘 다·시작만·끝만·같은 쪽", () => {
  assert.equal(draftSummary(draft("12", "40")), "12~40쪽");
  assert.equal(draftSummary(draft("12", "")), "12쪽부터");
  assert.equal(draftSummary(draft("", "40")), "40쪽까지");
  assert.equal(draftSummary(draft("12", "12")), "12쪽");
});

check("메모만 있으면 '메모 있음'", () => {
  assert.equal(draftSummary(draft("", "", "메모")), "메모 있음");
});

check("쪽수는 숫자로 읽어 보여 준다 (앞뒤 공백·앞의 0)", () => {
  assert.equal(draftSummary(draft(" 012 ", "40")), "12~40쪽");
});

check("잘못된 쪽수는 '쪽수를 확인해 주세요', 메모가 있으면 함께", () => {
  assert.equal(draftSummary(draft("abc", "40")), "쪽수를 확인해 주세요");
  assert.equal(draftSummary(draft("12", "0")), "쪽수를 확인해 주세요");
  assert.equal(draftSummary(draft("-1", "", "메모")), "쪽수를 확인해 주세요 · 메모 있음");
});

// 꽂기 버튼 문구 (화면 아래 고정 버튼·시트 버튼 공용)

check("고른 권수로 'N권 꽂기'", () => {
  assert.equal(submitLabel({ count: 1, pending: false, retry: false }), "1권 꽂기");
  assert.equal(submitLabel({ count: 3, pending: false, retry: false }), "3권 꽂기");
});

check("실패한 책을 다시 보낼 때는 'N권 다시 꽂기'", () => {
  assert.equal(submitLabel({ count: 2, pending: false, retry: true }), "2권 다시 꽂기");
});

check("보내는 중이면 '꽂는 중…' (권수·다시 보내기와 상관없이)", () => {
  assert.equal(submitLabel({ count: 2, pending: true, retry: false }), "꽂는 중…");
  assert.equal(submitLabel({ count: 2, pending: true, retry: true }), "꽂는 중…");
});

check("고른 책이 없으면 '책을 골라 주세요'", () => {
  assert.equal(submitLabel({ count: 0, pending: false, retry: false }), "책을 골라 주세요");
  assert.equal(submitLabel({ count: 0, pending: false, retry: true }), "책을 골라 주세요");
});

// 기록 화면에서 검색해 담기 (#71)

check("이번에 담은 책이 앞에, 그다음 읽는 중·멈춤 순서", () => {
  const added = [{ userBookId: 9 }];
  const reading = [{ userBookId: 1 }, { userBookId: 2 }];
  const paused = [{ userBookId: 3 }];
  assert.deepEqual(
    mergeLoggableBooks(added, reading, paused).map((b) => b.userBookId),
    [9, 1, 2, 3],
  );
});

check("담은 뒤 다시 조회해 목록에 같은 책이 들어와도 한 번만 (자리는 담은 자리 그대로)", () => {
  const added = [{ userBookId: 9, from: "added" }];
  const reading = [
    { userBookId: 9, from: "server" },
    { userBookId: 1, from: "server" },
  ];
  const merged = mergeLoggableBooks(added, reading, []);
  assert.deepEqual(
    merged.map((b) => b.userBookId),
    [9, 1],
  );
  assert.equal(merged[0].from, "added");
});

check("아무것도 담지 않았으면 기존 순서(orderLoggableBooks)와 같다", () => {
  const reading = [{ userBookId: 1 }, { userBookId: 2 }];
  const paused = [{ userBookId: 2 }, { userBookId: 3 }];
  assert.deepEqual(mergeLoggableBooks([], reading, paused), orderLoggableBooks(reading, paused));
  assert.deepEqual(mergeLoggableBooks([], undefined, undefined), []);
});

const shelf = [
  { userBookId: 1, status: "READING", itemId: 101 },
  { userBookId: 2, status: "PAUSED", itemId: 102 },
  { userBookId: 3, status: "DONE", itemId: 103 },
  { userBookId: 4, status: "WISH", itemId: 104 },
  { userBookId: 5, status: "READING", itemId: null },
];

check("서재에 읽는 중·멈춤으로 있으면 그 책을 고른다", () => {
  assert.deepEqual(alreadyInShelfAction(101, shelf), { kind: "pick", userBookId: 1 });
  assert.deepEqual(alreadyInShelfAction(102, shelf), { kind: "pick", userBookId: 2 });
});

check("다 읽은 책은 다시 읽기, 읽고 싶은 책은 읽는 중으로 바꾸기를 권한다", () => {
  assert.deepEqual(alreadyInShelfAction(103, shelf), { kind: "reread", userBookId: 3 });
  assert.deepEqual(alreadyInShelfAction(104, shelf), { kind: "start-reading", userBookId: 4 });
});

check("목록에 없으면 unknown (목록을 아직 못 받았을 때도)", () => {
  assert.deepEqual(alreadyInShelfAction(999, shelf), { kind: "unknown" });
  assert.deepEqual(alreadyInShelfAction(101, undefined), { kind: "unknown" });
  assert.deepEqual(alreadyInShelfAction(101, []), { kind: "unknown" });
});

check("직접 등록한 책(itemId 없음)은 검색 결과와 맞추지 않는다", () => {
  assert.deepEqual(alreadyInShelfAction(0, shelf), { kind: "unknown" });
});

check("서재에 있는 책 안내는 합니다체", () => {
  assert.equal(alreadyInShelfMessage("reread"), "다 읽은 책입니다. 다시 읽기를 시작하면 바로 고를 수 있습니다.");
  assert.equal(
    alreadyInShelfMessage("start-reading"),
    "읽고 싶은 책에 담겨 있습니다. 읽는 중으로 바꾸면 바로 고를 수 있습니다.",
  );
  assert.equal(alreadyInShelfMessage("unknown"), "이미 서재에 있는 책입니다. 서재에서 확인해 주세요.");
});

check("다시 읽기·읽는 중으로 바꾸기 버튼 문구 (누르는 중이면 '바꾸는 중…')", () => {
  assert.equal(resolveButtonLabel("reread", false), "다시 읽기 시작하고 고르기");
  assert.equal(resolveButtonLabel("start-reading", false), "읽는 중으로 바꾸고 고르기");
  assert.equal(resolveButtonLabel("reread", true), "바꾸는 중…");
  assert.equal(resolveButtonLabel("start-reading", true), "바꾸는 중…");
});

check("검색 결과 버튼: 위 목록에 있으면 고르기만, 없으면 담고 고르기, 누르는 중이면 '담는 중…'", () => {
  assert.equal(finderButtonLabel({ inList: false, pending: false }), "담고 고르기");
  assert.equal(finderButtonLabel({ inList: true, pending: false }), "목록에서 고르기");
  assert.equal(finderButtonLabel({ inList: false, pending: true }), "담는 중…");
});

check("담기·상태 바꾸기 오류 문구 (합니다체, 10권 초과는 정해진 문구)", () => {
  assert.equal(
    bookPickErrorText("READING_LIMIT_EXCEEDED"),
    "지금 10권을 읽고 있습니다. 한 권을 잠시 멈춤으로 바꿔 주세요.",
  );
  assert.equal(
    bookPickErrorText("INVALID_STATUS_TRANSITION"),
    "지금 상태에서는 바꿀 수 없습니다. 새로고침해 주세요.",
  );
  assert.equal(bookPickErrorText("NOT_FOUND"), "서재에서 찾을 수 없는 책입니다. 새로고침해 주세요.");
  // 나머지(네트워크·CSRF·도서 없음 등)는 null → 공통 문구(quickDoneErrorMessage)로 넘긴다
  assert.equal(bookPickErrorText("BOOK_NOT_FOUND"), null);
  assert.equal(bookPickErrorText(undefined), null);
});

// 기록 화면 맨 위 검색창: 검색어가 있으면 목록 대신 검색 결과 (#71)

check("검색어가 비었거나 공백뿐이면 목록 화면", () => {
  assert.equal(isSearching(""), false);
  assert.equal(isSearching("   "), false);
  assert.equal(isSearching("\t\n "), false);
});

check("글자가 하나라도 있으면 검색 결과 화면 (앞뒤 공백 상관없이)", () => {
  assert.equal(isSearching("a"), true);
  assert.equal(isSearching(" 소설 "), true);
});

// 이미 남긴 기록 고치기·지우기 (#73)

check("기존 기록 → 입력 초기값: 숫자는 문자열, 없으면 빈 칸", () => {
  assert.deepEqual(logDraftFromLog({ startPage: 10, endPage: 29, memo: "밑줄 친 문장" }), {
    startPage: "10",
    endPage: "29",
    memo: "밑줄 친 문장",
  });
  assert.deepEqual(logDraftFromLog({ startPage: null, endPage: null, memo: null }), {
    startPage: "",
    endPage: "",
    memo: "",
  });
  assert.deepEqual(logDraftFromLog({ startPage: 30, endPage: null, memo: null }), {
    startPage: "30",
    endPage: "",
    memo: "",
  });
});

check("기존 기록 → 입력 초기값: 응답에 칸이 아예 없어도(undefined) 'undefined' 글자가 아니라 빈 칸", () => {
  // 프론트가 먼저 배포되고 서버가 아직 예전 응답(필드 없음)을 줄 때
  const legacy = {} as SavedLogContent;
  assert.deepEqual(logDraftFromLog(legacy), { startPage: "", endPage: "", memo: "" });
});

check("수정 요청 본문: 그대로 저장하면 원래 값, 빈 칸으로 지우면 null (전체 교체)", () => {
  const draft = logDraftFromLog({ startPage: 10, endPage: 29, memo: "메모" });
  assert.deepEqual(validateLogDraft(draft), { ok: true, content: { startPage: 10, endPage: 29, memo: "메모" } });
  assert.deepEqual(validateLogDraft({ ...draft, startPage: "", endPage: " ", memo: "  " }), {
    ok: true,
    content: { startPage: null, endPage: null, memo: null },
  });
  assert.deepEqual(validateLogDraft(logDraftFromLog({ startPage: null, endPage: null, memo: null })), {
    ok: true,
    content: { startPage: null, endPage: null, memo: null },
  });
});

check("수정 입력도 하루 기록과 같은 규칙 (끝 쪽이 시작 쪽보다 작으면 오류)", () => {
  const draft = logDraftFromLog({ startPage: 10, endPage: 29, memo: null });
  assert.deepEqual(validateLogDraft({ ...draft, endPage: "9" }), { ok: false, error: "PAGE_RANGE" });
  assert.deepEqual(validateLogDraft({ ...draft, startPage: "0" }), { ok: false, error: "START_PAGE" });
});

check("기록 고치기·지우기 오류 문구 (합니다체)", () => {
  assert.equal(logEditErrorText("NOT_FOUND"), "이미 지워졌거나 찾을 수 없는 기록입니다. 새로고침해 주세요.");
  assert.equal(logEditErrorText("INVALID_REQUEST"), "쪽수와 메모를 확인해 주세요.");
  // 나머지(네트워크·CSRF 등)는 null → 공통 문구(quickDoneErrorMessage)로 넘긴다
  assert.equal(logEditErrorText("INVALID_CSRF_TOKEN"), null);
  assert.equal(logEditErrorText(undefined), null);
});

check("기록하면서 완독 체크 글자: 오늘이면 오늘, 지난 날이면 이날 (#94)", () => {
  assert.equal(finishLabel("2026-12-08", "2026-12-08"), "오늘 다 읽었습니다 (완독)");
  assert.equal(finishLabel("2026-12-05", "2026-12-08"), "이날 다 읽었습니다 (완독)");
});

check("이미 꽂은 책(#109): 같은 책·같은 회독만. 다시 읽기 시작한 책은 또 꽂을 수 있다", () => {
  const spines = [{ userBookId: 1, cycleNo: 1 }, { userBookId: 2, cycleNo: 2 }];
  assert.equal(isLoggedOn(spines, 1, 1), true);
  assert.equal(isLoggedOn(spines, 1, 2), false);
  assert.equal(isLoggedOn(spines, 3, 1), false);
  assert.equal(isLoggedOn(spines, 1, undefined), false);
  assert.equal(isLoggedOn([], 1, 1), false);
});

check("기록 화면 제목(#109): 지난 날짜에는 오늘이라고 하지 않는다", () => {
  assert.equal(logHeading("2026-12-05", "2026-12-05"), "오늘 읽은 책 꽂기");
  assert.equal(logHeading("2026-12-04", "2026-12-05"), "이날 읽은 책 꽂기");
});

console.log(`\n${passed}개 확인 통과`);
