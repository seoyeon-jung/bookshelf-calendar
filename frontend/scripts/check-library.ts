/**
 * 서재 책장 계산 확인 스크립트 (#77, 테스트 도구 없이 Node 내장 assert만 사용)
 * 실행: cd frontend && node scripts/check-library.ts
 * 실패하면 assert 에러로 종료 코드 1이 된다.
 */
import assert from "node:assert/strict";
import {
  DEFAULT_ROW_WIDTH,
  LIBRARY_SPINE_GAP,
  PLACEHOLDER_RATIO,
  imageSpineWidth,
  isPlaceholderSpine,
  resolveFace,
  SHELF_ORDER,
  SPINE_HEIGHT_DEFAULT,
  SPINE_HEIGHT_MAX,
  SPINE_HEIGHT_MIN,
  SPINE_PX_PER_MM,
  SPINE_WIDTH_DEFAULT,
  SPINE_WIDTH_MIN,
  spineWidthMax,
  coverColorSeed,
  cycleText,
  emptyShelfText,
  groupShelves,
  libraryBookTitle,
  libraryShelfName,
  libraryHeight,
  libraryWidth,
  splitRows,
  spineFace,
  spineLabel,
  type LibraryBook,
} from "../src/shelf/library.ts";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  passed++;
  console.log(`ok - ${name}`);
}

/** 테스트용 서재 항목. 기본은 책등 이미지가 있는 YES24 책 (도서 정보는 가짜 값) */
function book(userBookId: number, over: Partial<LibraryBook> = {}): LibraryBook {
  return {
    userBookId,
    status: "READING",
    source: "YES24",
    color: "spine-3",
    currentCycle: { cycleNo: 1, finishedAt: null, finishedPrecision: null },
    bookInfo: { title: `책 ${userBookId}`, spineUrl: `https://example.test/${userBookId}/SIDE/L`, length: 210, height: 20 },
    bookInfoUnavailableReason: null,
    ...over,
  };
}

// ---- 선반 나누기 ----
check("선반은 읽는 중 · 잠시 멈춤 · 완독 · 읽고 싶은 책 순서로 항상 4개", () => {
  assert.deepEqual(SHELF_ORDER, ["READING", "PAUSED", "DONE", "WISH"]);
  const shelves = groupShelves([]);
  assert.deepEqual(
    shelves.map((s) => s.label),
    ["읽는 중", "잠시 멈춤", "완독", "읽고 싶은 책"],
  );
  assert.ok(shelves.every((s) => s.books.length === 0 && s.countText === "0권"));
});

check("상태별로 나누고 권수를 붙이며, 받은 순서(최근 담은 순)를 유지한다", () => {
  const items = [
    book(1, { status: "WISH", currentCycle: null }),
    book(2, { status: "DONE" }),
    book(3, { status: "READING" }),
    book(4, { status: "DONE" }),
    book(5, { status: "READING" }),
  ];
  const shelves = groupShelves(items);
  assert.deepEqual(
    shelves.map((s) => [s.status, s.books.map((b) => b.userBookId), s.countText]),
    [
      ["READING", [3, 5], "2권"],
      ["PAUSED", [], "0권"],
      ["DONE", [2, 4], "2권"],
      ["WISH", [1], "1권"],
    ],
  );
});

check("빈 선반 안내는 상태마다 짧은 문장", () => {
  assert.equal(emptyShelfText("READING"), "읽는 중인 책이 없습니다.");
  assert.equal(emptyShelfText("PAUSED"), "잠시 멈춘 책이 없습니다.");
  assert.equal(emptyShelfText("DONE"), "완독한 책이 없습니다.");
  assert.equal(emptyShelfText("WISH"), "읽고 싶은 책이 없습니다.");
});

check("선반 이름(스크린리더): '읽는 중, 2권'", () => {
  assert.equal(libraryShelfName("READING", 2), "읽는 중, 2권");
  assert.equal(libraryShelfName("WISH", 0), "읽고 싶은 책, 0권");
});

// ---- 책등 크기 (실제 비율: 1mm = 1.1px, 사용자 결정 12/5) ----
check("높이: 책 세로(mm) × 1.1px, 170~260px로 보정 (200mm → 220px)", () => {
  assert.equal(SPINE_PX_PER_MM, 1.1);
  assert.equal(SPINE_HEIGHT_MIN, 170);
  assert.equal(SPINE_HEIGHT_MAX, 260);
  assert.equal(libraryHeight(200), 220);
  assert.equal(libraryHeight(188), 207);
  assert.equal(libraryHeight(210), 231);
  assert.equal(libraryHeight(225), 248);
  // 아주 작은 판형·아주 큰 판형은 끝값
  assert.equal(libraryHeight(150), 170);
  assert.equal(libraryHeight(160), 176);
  assert.equal(libraryHeight(236), 260);
  assert.equal(libraryHeight(300), 260);
});

check("높이: 세로 순서를 지킨다, 언제나 170~260px (터치 높이 120px 이상)", () => {
  let prev = 0;
  for (let mm = 1; mm <= 400; mm++) {
    const h = libraryHeight(mm);
    assert.ok(h >= prev, `${mm}mm`);
    assert.ok(h >= 170 && h <= 260, `${mm}mm`);
    assert.equal(Number.isInteger(h), true);
    prev = h;
  }
});

check("높이: mm가 없거나 0 이하면 기본 220px", () => {
  assert.equal(SPINE_HEIGHT_DEFAULT, 220);
  assert.equal(libraryHeight(null), 220);
  assert.equal(libraryHeight(0), 220);
  assert.equal(libraryHeight(-5), 220);
});

check("폭 상한: 높이 × 0.35(플레이스홀더 기준 비율)를 내림", () => {
  assert.equal(spineWidthMax(220), 77);
  assert.equal(spineWidthMax(170), 59);
  assert.equal(spineWidthMax(260), 91);
});

check("폭: 두께(mm) × 1.1px, 24px 아래는 24px, 위로는 높이 × 0.35까지", () => {
  assert.equal(SPINE_WIDTH_MIN, 24);
  assert.equal(libraryWidth(25, 220), 28);
  assert.equal(libraryWidth(30, 220), 33);
  assert.equal(libraryWidth(60, 220), 66);
  assert.equal(libraryWidth(22, 220), 24);
  assert.equal(libraryWidth(10, 220), 24);
  assert.equal(libraryWidth(1, 220), 24);
  assert.equal(libraryWidth(100, 220), 77);
  assert.equal(libraryWidth(100, 170), 59);
});

check("폭: 두께 순서를 지킨다 (두꺼운 책이 좁아지지 않음), 언제나 24px 이상", () => {
  let prev = 0;
  for (let mm = 1; mm <= 120; mm++) {
    const w = libraryWidth(mm, 220);
    assert.ok(w >= prev, `${mm}mm`);
    assert.ok(w >= 24 && w <= 77, `${mm}mm`);
    assert.equal(Number.isInteger(w), true);
    prev = w;
  }
});

check("폭: mm가 없거나 0 이하면 기본 폭 28px", () => {
  assert.equal(SPINE_WIDTH_DEFAULT, 28);
  assert.equal(libraryWidth(null, 220), 28);
  assert.equal(libraryWidth(0, 220), 28);
});

// ---- 줄 나누기 ----
check("줄 나누기: 0권이면 줄 없음, 한 줄에 다 들어가면 한 줄", () => {
  assert.deepEqual(splitRows([], (n: number) => n, 100, 2), []);
  assert.deepEqual(splitRows([30, 30, 30], (n) => n, 100, 2), [[30, 30, 30]]);
});

check("줄 나누기: 딱 맞으면 같은 줄, 1px 넘치면 다음 줄 (간격 포함)", () => {
  // 30 + 2 + 30 + 2 + 30 = 94
  assert.deepEqual(splitRows([30, 30, 30], (n) => n, 94, 2), [[30, 30, 30]]);
  assert.deepEqual(splitRows([30, 30, 30], (n) => n, 93, 2), [[30, 30], [30]]);
});

check("줄 나누기: 폭이 서로 다른 책등도 순서대로 채운다, 줄보다 넓은 책등도 혼자 한 줄", () => {
  assert.deepEqual(splitRows([44, 24, 44, 24, 44], (n) => n, 100, 3), [[44, 24], [44, 24], [44]]);
  assert.deepEqual(splitRows([44, 24], (n) => n, 30, 3), [[44], [24]]);
});

check("줄 나누기: 390px 화면 기준 너비에 44px 책등은 7권, 가장 얇은 책등(24px)은 12권", () => {
  assert.equal(DEFAULT_ROW_WIDTH, 342);
  assert.equal(LIBRARY_SPINE_GAP, 4);
  const thick = splitRows(Array(8).fill(44), (n: number) => n, DEFAULT_ROW_WIDTH, LIBRARY_SPINE_GAP);
  assert.deepEqual(thick.map((r) => r.length), [7, 1]);
  const thin = splitRows(Array(13).fill(24), (n: number) => n, DEFAULT_ROW_WIDTH, LIBRARY_SPINE_GAP);
  assert.deepEqual(thin.map((r) => r.length), [12, 1]);
});

// ---- 책등 모양 ----
check("책등: YES24 책에 책등 이미지가 있으면 이미지, 크기는 판형으로", () => {
  const face = spineFace(book(1, { bookInfo: { title: "가", spineUrl: "https://example.test/s", length: 225, height: 25 } }));
  assert.deepEqual(face, {
    kind: "image",
    url: "https://example.test/s",
    width: 28,
    height: 248,
    reread: false,
    colorKey: "spine-3",
    title: "가",
  });
});

check("책등: 이미지가 없거나 도서 정보 조회 실패·CUSTOM이면 서버 색 + 세로 제목(대체 문구), 기본 크기", () => {
  const noImage = spineFace(book(2, { bookInfo: { title: "나", spineUrl: null, length: 190, height: 12 } }));
  assert.equal(noImage.kind, "color");
  assert.equal(noImage.title, "나");
  assert.equal(noImage.height, 209);
  assert.equal(noImage.width, 24);

  const failed = spineFace(book(3, { bookInfo: null, bookInfoUnavailableReason: "TEMPORARY", color: "spine-5" }));
  assert.deepEqual(failed, {
    kind: "color",
    url: null,
    width: 28,
    height: 220,
    reread: false,
    colorKey: "spine-5",
    title: "책 정보를 불러오지 못했습니다",
  });

  const custom = spineFace(book(4, { source: "CUSTOM", bookInfo: null, color: "spine-1" }));
  assert.equal(custom.kind, "color");
  assert.equal(custom.title, "직접 등록한 책");
  assert.equal(custom.colorKey, "spine-1");

  const notFound = spineFace(book(5, { bookInfo: null, bookInfoUnavailableReason: "NOT_FOUND" }));
  assert.equal(notFound.title, "책 정보 없음");
});

check("책등: 2회독 이상이면 회독 표시, WISH(회독 없음)는 없음", () => {
  assert.equal(spineFace(book(1, { currentCycle: { cycleNo: 2, finishedAt: null, finishedPrecision: null } })).reread, true);
  assert.equal(spineFace(book(1)).reread, false);
  assert.equal(spineFace(book(1, { status: "WISH", currentCycle: null })).reread, false);
});

// ---- 글자 ----
check("제목: 도서 정보 제목, 없으면 대체 문구 (조회 실패 · CUSTOM · 정보 없음)", () => {
  assert.equal(libraryBookTitle(book(1)), "책 1");
  assert.equal(libraryBookTitle(book(1, { bookInfo: { title: null, spineUrl: null, length: null, height: null } })), "책 정보 없음");
  assert.equal(libraryBookTitle(book(1, { source: "CUSTOM", bookInfo: null })), "직접 등록한 책");
  assert.equal(
    libraryBookTitle(book(1, { bookInfo: null, bookInfoUnavailableReason: "TEMPORARY" })),
    "책 정보를 불러오지 못했습니다",
  );
});

check("회독 문구: 'N회독', 완독했으면 완독 시점까지, 회독이 없으면 null", () => {
  assert.equal(cycleText(book(1)), "1회독");
  assert.equal(
    cycleText(book(1, { currentCycle: { cycleNo: 2, finishedAt: "2026-11-15", finishedPrecision: "DAY" } })),
    "2회독 · 2026-11-15 완독",
  );
  assert.equal(
    cycleText(book(1, { currentCycle: { cycleNo: 1, finishedAt: "2026-03-01", finishedPrecision: "MONTH" } })),
    "1회독 · 2026-03 완독",
  );
  assert.equal(cycleText(book(1, { status: "WISH", currentCycle: null })), null);
});

check("책등 aria-label: '제목, 상태, N회독', 회독이 없으면 상태까지", () => {
  assert.equal(spineLabel(book(7)), "책 7, 읽는 중, 1회독");
  assert.equal(
    spineLabel(book(7, { status: "DONE", currentCycle: { cycleNo: 2, finishedAt: "2026-11-15", finishedPrecision: "DAY" } })),
    "책 7, 완독, 2회독",
  );
  assert.equal(spineLabel(book(7, { status: "WISH", currentCycle: null })), "책 7, 읽고 싶은 책");
  assert.equal(spineLabel(book(7, { source: "CUSTOM", bookInfo: null, status: "PAUSED" })), "직접 등록한 책, 잠시 멈춤, 1회독");
});

check("시트 대체 표지 색: 색 키 → BookCard seed (spine-N → N-1), 모르는 키는 0", () => {
  assert.equal(coverColorSeed("spine-1"), 0);
  assert.equal(coverColorSeed("spine-3"), 2);
  assert.equal(coverColorSeed("spine-6"), 5);
  assert.equal(coverColorSeed("spine-7"), 0);
  assert.equal(coverColorSeed("#ffffff"), 0);
});

// ---- 책등 이미지 실제 비율 (#77 브라우저 확인 후 수정) ----
check("이미지 폭: 실제 비율 × 높이, 24px 아래는 24px(이미지는 가운데), 위로는 높이 × 0.35까지", () => {
  // 30×200 이미지를 220px 높이로: 33
  assert.equal(imageSpineWidth(30, 200, 220), 33);
  // 20×200 → 22 → 24 (하한)
  assert.equal(imageSpineWidth(20, 200, 220), 24);
  // 40×200 → 44
  assert.equal(imageSpineWidth(40, 200, 220), 44);
  // 40×200 → 248px 높이면 49.6 → 50
  assert.equal(imageSpineWidth(40, 200, 248), 50);
  // 상한 (높이 220 × 0.35 = 77)
  assert.equal(imageSpineWidth(100, 200, 220), 77);
});

check("플레이스홀더 판정: 폭/높이가 0.35보다 넓으면(또는 크기를 모르면) 진짜 책등이 아니다", () => {
  assert.equal(PLACEHOLDER_RATIO, 0.35);
  assert.equal(isPlaceholderSpine(30, 600), false);
  assert.equal(isPlaceholderSpine(50, 200), false);
  assert.equal(isPlaceholderSpine(70, 200), false); // 0.35 딱 = 책등으로 본다
  assert.equal(isPlaceholderSpine(71, 200), true);
  assert.equal(isPlaceholderSpine(500, 500), true); // 정사각 "이미지 준비중"
  assert.equal(isPlaceholderSpine(0, 0), true);
  assert.equal(isPlaceholderSpine(10, 0), true);
});

check("이미지 상태 반영: 불러오기 전은 판형 폭으로 자리만, 진짜 책등이면 비율 폭, 플레이스홀더·실패면 색 책등", () => {
  const face = spineFace(book(1, { bookInfo: { title: "가", spineUrl: "https://example.test/s", length: 225, height: 25 } }));
  assert.equal(face.width, 28);

  assert.deepEqual(resolveFace(face, undefined), face);
  assert.deepEqual(resolveFace(face, { kind: "loaded", naturalWidth: 40, naturalHeight: 200 }), { ...face, width: 50 });

  const placeholder = resolveFace(face, { kind: "loaded", naturalWidth: 300, naturalHeight: 300 });
  assert.deepEqual(placeholder, { ...face, kind: "color", url: null });

  const failed = resolveFace(face, { kind: "failed" });
  assert.deepEqual(failed, { ...face, kind: "color", url: null });
});

check("이미지 상태 반영: 원래 색 책등(이미지 없음)은 상태와 관계없이 그대로", () => {
  const color = spineFace(book(2, { source: "CUSTOM", bookInfo: null }));
  assert.deepEqual(resolveFace(color, { kind: "loaded", naturalWidth: 40, naturalHeight: 200 }), color);
  assert.deepEqual(resolveFace(color, { kind: "failed" }), color);
});

check("이미지 폭이 바뀌면 줄 나누기도 바뀐다 (판형 폭 28px은 10권 + 5권 → 실제 비율 폭 24px이면 12권 + 3권)", () => {
  const faces = Array.from({ length: 15 }, (_, i) =>
    spineFace(book(i, { bookInfo: { title: "가", spineUrl: "https://example.test/s", length: 225, height: 25 } })),
  );
  const before = splitRows(faces, (f) => f.width, DEFAULT_ROW_WIDTH, LIBRARY_SPINE_GAP);
  assert.deepEqual(before.map((r) => r.length), [10, 5]);
  const after = faces.map((f) => resolveFace(f, { kind: "loaded", naturalWidth: 10, naturalHeight: 200 }));
  assert.deepEqual(splitRows(after, (f) => f.width, DEFAULT_ROW_WIDTH, LIBRARY_SPINE_GAP).map((r) => r.length), [12, 3]);
});

console.log(`\n${passed}개 확인 통과`);
