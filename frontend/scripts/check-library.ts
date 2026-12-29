/**
 * 서재 책장 계산 확인 스크립트 (#77, 테스트 도구 없이 Node 내장 assert만 사용)
 * 실행: cd frontend && node scripts/check-library.ts
 * 실패하면 assert 에러로 종료 코드 1이 된다.
 */
import assert from "node:assert/strict";
import {
  DEFAULT_ROW_WIDTH,
  LIBRARY_SPINE_GAP,
  FOLDED_SHELVES,
  MINI_SPINE_MAX,
  libraryView,
  miniSpines,
  parseFolded,
  toggleFolded,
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
  removeBookText,
  cycleText,
  emptyShelfText,
  groupShelves,
  libraryBookTitle,
  libraryShelfName,
  libraryHeight,
  libraryWidth,
  splitRows,
  libraryDecor,
  rowUsedWidth,
  DECOR_CLEARANCE,
  DECOR_GAP,
  spineFace,
  spineLabel,
  readingStatusOf,
  statusChangedText,
  statusActions,
  wishAddState,
  wishAddText,
  type LibraryBook,
  applyStatusChange,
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

// ---- 책등 크기 (실제 비율: 1mm = 0.75px, 사용자 결정 12/5) ----
check("높이: 책 세로(mm) × 0.75px, 120~180px로 보정 (200mm → 150px)", () => {
  assert.equal(SPINE_PX_PER_MM, 0.75);
  assert.equal(SPINE_HEIGHT_MIN, 120);
  assert.equal(SPINE_HEIGHT_MAX, 180);
  assert.equal(libraryHeight(200), 150);
  assert.equal(libraryHeight(188), 141);
  assert.equal(libraryHeight(210), 158);
  assert.equal(libraryHeight(225), 169);
  assert.equal(libraryHeight(170), 128);
  // 아주 작은 판형·아주 큰 판형은 끝값
  assert.equal(libraryHeight(150), 120);
  assert.equal(libraryHeight(160), 120);
  assert.equal(libraryHeight(236), 177);
  assert.equal(libraryHeight(240), 180);
  assert.equal(libraryHeight(300), 180);
});

check("높이: 세로 순서를 지킨다, 언제나 120~180px (터치 높이 120px 이상)", () => {
  let prev = 0;
  for (let mm = 1; mm <= 400; mm++) {
    const h = libraryHeight(mm);
    assert.ok(h >= prev, `${mm}mm`);
    assert.ok(h >= 120 && h <= 180, `${mm}mm`);
    assert.equal(Number.isInteger(h), true);
    prev = h;
  }
});

check("높이: mm가 없거나 0 이하면 기본 150px", () => {
  assert.equal(SPINE_HEIGHT_DEFAULT, 150);
  assert.equal(libraryHeight(null), 150);
  assert.equal(libraryHeight(0), 150);
  assert.equal(libraryHeight(-5), 150);
});

check("폭 상한: 높이 × 0.35(플레이스홀더 기준 비율)를 내림", () => {
  assert.equal(spineWidthMax(150), 52);
  assert.equal(spineWidthMax(120), 42);
  assert.equal(spineWidthMax(180), 63);
});

check("폭: 두께(mm) × 0.75px, 24px 아래는 24px, 위로는 높이 × 0.35까지", () => {
  assert.equal(SPINE_WIDTH_MIN, 24);
  assert.equal(libraryWidth(40, 150), 30);
  assert.equal(libraryWidth(60, 150), 45);
  assert.equal(libraryWidth(33, 150), 25);
  assert.equal(libraryWidth(32, 150), 24);
  assert.equal(libraryWidth(10, 150), 24);
  assert.equal(libraryWidth(1, 150), 24);
  assert.equal(libraryWidth(100, 150), 52);
  assert.equal(libraryWidth(100, 120), 42);
});

check("폭: 두께 순서를 지킨다 (두꺼운 책이 좁아지지 않음), 언제나 24px 이상", () => {
  let prev = 0;
  for (let mm = 1; mm <= 120; mm++) {
    const w = libraryWidth(mm, 150);
    assert.ok(w >= prev, `${mm}mm`);
    assert.ok(w >= 24 && w <= 52, `${mm}mm`);
    assert.equal(Number.isInteger(w), true);
    prev = w;
  }
});

check("폭: mm가 없거나 0 이하면 기본 폭 28px", () => {
  assert.equal(SPINE_WIDTH_DEFAULT, 28);
  assert.equal(libraryWidth(null, 150), 28);
  assert.equal(libraryWidth(0, 150), 28);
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

// ---- 빈자리 소품 (#108) ----
const kinds = (status: LibraryBook["status"], used: number, row = DEFAULT_ROW_WIDTH) =>
  libraryDecor(status, used, row).map((d) => d.kind);

check("소품: 책이 적으면 상태마다 정해진 소품, 꽉 찬 줄에는 없다", () => {
  assert.deepEqual(kinds("READING", 28), ["turtle"]);
  assert.deepEqual(kinds("DONE", 98), ["bowl", "haetae"]);
  assert.deepEqual(kinds("PAUSED", 28), ["tea", "brush"]);
  assert.deepEqual(kinds("WISH", 28), ["coral", "rabbit"]);
  for (const status of SHELF_ORDER) assert.deepEqual(kinds(status, DEFAULT_ROW_WIDTH), []);
});

check("소품: 자리가 줄면 하나씩 빠지고, 어떤 폭에서도 책과 겹치지 않는다", () => {
  assert.deepEqual(kinds("DONE", 220), ["haetae"]);
  for (const status of SHELF_ORDER) {
    for (const row of [272, 312, DEFAULT_ROW_WIDTH, 390]) {
      let before = Infinity;
      for (let used = 0; used <= row + 50; used++) {
        const items = libraryDecor(status, used, row);
        const width = items.reduce((sum, d) => sum + d.width + DECOR_GAP, 0);
        if (items.length > 0) assert.ok(used + DECOR_CLEARANCE + width <= row, `${status} ${used}/${row}`);
        assert.ok(items.length <= before);
        before = items.length;
      }
    }
  }
});

check("줄에 꽂힌 폭: 책 사이 간격만 더한다", () => {
  assert.equal(rowUsedWidth([]), 0);
  assert.equal(rowUsedWidth([28]), 28);
  assert.equal(rowUsedWidth([30, 26, 34]), 98);
});

// ---- 책등 모양 ----
check("책등: YES24 책에 책등 이미지가 있으면 이미지, 크기는 판형으로", () => {
  const face = spineFace(book(1, { bookInfo: { title: "가", spineUrl: "https://example.test/s", length: 225, height: 25 } }));
  assert.deepEqual(face, {
    kind: "image",
    url: "https://example.test/s",
    width: 24,
    height: 169,
    reread: false,
    colorKey: "spine-3",
    title: "가",
  });
});

check("책등: 이미지가 없거나 도서 정보 조회 실패·CUSTOM이면 서버 색 + 세로 제목(대체 문구), 기본 크기", () => {
  const noImage = spineFace(book(2, { bookInfo: { title: "나", spineUrl: null, length: 190, height: 12 } }));
  assert.equal(noImage.kind, "color");
  assert.equal(noImage.title, "나");
  assert.equal(noImage.height, 143);
  assert.equal(noImage.width, 24);

  const failed = spineFace(book(3, { bookInfo: null, bookInfoUnavailableReason: "TEMPORARY", color: "spine-5" }));
  assert.deepEqual(failed, {
    kind: "color",
    url: null,
    width: 28,
    height: 150,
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
  // 40×200 이미지를 150px 높이로: 30
  assert.equal(imageSpineWidth(40, 200, 150), 30);
  // 20×200 → 15 → 24 (하한)
  assert.equal(imageSpineWidth(20, 200, 150), 24);
  // 60×200 → 45
  assert.equal(imageSpineWidth(60, 200, 150), 45);
  // 40×200 → 169px 높이면 33.8 → 34
  assert.equal(imageSpineWidth(40, 200, 169), 34);
  // 상한 (높이 150 × 0.35 = 52)
  assert.equal(imageSpineWidth(100, 200, 150), 52);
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
  assert.equal(face.width, 24);

  assert.deepEqual(resolveFace(face, undefined), face);
  assert.deepEqual(resolveFace(face, { kind: "loaded", naturalWidth: 40, naturalHeight: 200 }), { ...face, width: 34 });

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

check("이미지 폭이 바뀌면 줄 나누기도 바뀐다 (판형 폭 24px은 12권 + 3권 → 실제 비율 폭 51px이면 6권 + 6권 + 3권)", () => {
  const faces = Array.from({ length: 15 }, (_, i) =>
    spineFace(book(i, { bookInfo: { title: "가", spineUrl: "https://example.test/s", length: 225, height: 25 } })),
  );
  const before = splitRows(faces, (f) => f.width, DEFAULT_ROW_WIDTH, LIBRARY_SPINE_GAP);
  assert.deepEqual(before.map((r) => r.length), [12, 3]);
  // 60×200 이미지 × 169px = 50.7 → 51
  const after = faces.map((f) => resolveFace(f, { kind: "loaded", naturalWidth: 60, naturalHeight: 200 }));
  assert.equal(after[0].width, 51);
  assert.deepEqual(splitRows(after, (f) => f.width, DEFAULT_ROW_WIDTH, LIBRARY_SPINE_GAP).map((r) => r.length), [6, 6, 3]);
});

// ---- 화면 배치 (읽는 중·잠시 멈춤은 항상, 읽고 싶은 책·완독은 눌러서 펼치기, 사용자 결정 12/24) ----
check("작은 책장 칸: 읽고 싶은 책 · 완독 순서, URL 값 wish|done", () => {
  assert.deepEqual(
    FOLDED_SHELVES.map((f) => [f.key, f.status]),
    [
      ["wish", "WISH"],
      ["done", "DONE"],
    ],
  );
});

check("펼친 칸 파싱: 아는 값만, 없거나 모르는 값·대문자·예전 paused는 모두 닫힘", () => {
  assert.equal(parseFolded("wish"), "wish");
  assert.equal(parseFolded("done"), "done");
  for (const value of [null, "", "paused", "reading", "WISH", "toString"]) assert.equal(parseFolded(value), null);
});

check("칸 누르기: 닫혀 있으면 펼치고, 다른 칸이면 그 칸만, 펼친 칸이면 닫는다", () => {
  assert.equal(toggleFolded(null, "wish"), "wish");
  assert.equal(toggleFolded("wish", "done"), "done");
  assert.equal(toggleFolded("wish", "wish"), null);
});

check("화면 나누기: 읽는 중·잠시 멈춤은 항상, 칸 2개는 권수와 함께, 펼친 칸의 선반 하나", () => {
  const items = [
    book(1, { status: "WISH", currentCycle: null }),
    book(2, { status: "DONE" }),
    book(3, { status: "READING" }),
    book(4, { status: "DONE" }),
    book(5, { status: "READING" }),
    book(6, { status: "PAUSED" }),
  ];
  const view = libraryView(items, "wish");
  assert.deepEqual(
    view.always.map((s) => [s.status, s.books.map((b) => b.userBookId), s.countText]),
    [
      ["READING", [3, 5], "2권"],
      ["PAUSED", [6], "1권"],
    ],
  );
  assert.deepEqual(
    view.folded.map((f) => [f.key, f.shelf.label, f.shelf.books.length]),
    [
      ["wish", "읽고 싶은 책", 1],
      ["done", "완독", 2],
    ],
  );
  assert.equal(view.opened?.status, "WISH");
  assert.deepEqual(view.opened?.books.map((b) => b.userBookId), [1]);
  assert.equal(libraryView(items, null).opened, null);
});

check("화면 나누기: 책이 없어도 선반 2개·칸 2개는 있고, 빈 칸도 펼칠 수 있다", () => {
  const view = libraryView([], "done");
  assert.deepEqual(view.always.map((s) => s.books.length), [0, 0]);
  assert.deepEqual(view.folded.map((f) => f.shelf.books.length), [0, 0]);
  assert.equal(view.opened?.status, "DONE");
  assert.equal(view.opened?.books.length, 0);
});

check("작은 책: 앞에서부터 최대 8권, 320px 화면의 칸 안쪽(111px)에 들어간다", () => {
  assert.deepEqual(miniSpines([]), []);
  assert.deepEqual(miniSpines(["spine-2", "spine-5"]).map((s) => s.color), ["spine-2", "spine-5"]);
  const many = miniSpines(Array(50).fill("spine-1"));
  assert.equal(many.length, MINI_SPINE_MAX);
  assert.ok(many.reduce((sum, s) => sum + s.width, 0) + 2 * (many.length - 1) <= 111);
});

check("상태 버튼: 백엔드 전이표대로만 (#93)", () => {
  const names = (status: Parameters<typeof statusActions>[0]) =>
    statusActions(status).map((a) => (a.kind === "reread" ? "reread" : a.target));
  assert.deepEqual(names("WISH"), ["READING"]);
  assert.deepEqual(names("READING"), ["DONE", "PAUSED"]);
  assert.deepEqual(names("PAUSED"), ["READING"]);
  assert.deepEqual(names("DONE"), ["reread"]);
  // 전이표에 없는 방향은 버튼이 없다
  assert.ok(!names("READING").includes("WISH"));
  assert.ok(!names("PAUSED").includes("DONE"));
  assert.ok(!names("WISH").includes("DONE"));
});

// 리뷰 반영으로 기대값 변경: 다시 읽기도 새 회독이 생겨 되돌릴 수 없으므로 확인 대상에 넣었다 (사용자 승인 12/8)
check("상태 버튼: 되돌릴 수 없는 완독·다시 읽기만 한 번 더 묻는다 (#93)", () => {
  for (const status of SHELF_ORDER) {
    for (const a of statusActions(status)) {
      const irreversible = a.kind === "reread" || a.target === "DONE";
      assert.equal(a.confirm !== null, irreversible, `${status} → ${a.label}`);
      if (a.confirm) {
        assert.ok(a.confirm.question.length > 0);
        assert.ok(a.confirm.button.length > 0);
      }
    }
  }
});

check("상태를 바꾼 뒤 문구 (#93)", () => {
  assert.equal(statusChangedText("DONE", false, 1), "완독으로 바꿨습니다.");
  assert.equal(statusChangedText("PAUSED", false, 1), "잠시 멈춤으로 바꿨습니다.");
  assert.equal(statusChangedText("READING", false, 1), "읽는 중으로 바꿨습니다.");
  assert.equal(statusChangedText("READING", true, 2), "다시 읽기를 시작했습니다 (2회독).");
  assert.equal(statusChangedText("READING", true, null), "다시 읽기를 시작했습니다.");
});

check("달력 기록의 상태: 읽는 중 목록의 같은 책·같은 회독일 때만 READING (#93)", () => {
  const reading = [
    { userBookId: 1, currentCycle: { cycleNo: 1 } },
    { userBookId: 2, currentCycle: { cycleNo: 2 } },
  ];
  assert.equal(readingStatusOf(reading, 1, 1), "READING");
  assert.equal(readingStatusOf(reading, 2, 2), "READING");
  // 다시 읽는 중인 책의 지난 회독 기록
  assert.equal(readingStatusOf(reading, 2, 1), null);
  // 읽는 중 목록에 없는 책 (잠시 멈춤·완독)
  assert.equal(readingStatusOf(reading, 3, 1), null);
  assert.equal(readingStatusOf([], 1, 1), null);
});

check("서재에서 뺄 때 함께 지워지는 것 (#128)", () => {
  assert.equal(removeBookText("DONE", { logCount: 12, cycleCount: 1 }), "하루 기록 12개와 완독 기록도 함께 지워지고 되돌릴 수 없습니다.");
  assert.equal(removeBookText("DONE", { logCount: 0, cycleCount: 1 }), "완독 기록도 함께 지워지고 되돌릴 수 없습니다.");
  // 읽는 중에도 회독은 1개지만 완독한 적은 없다
  assert.equal(removeBookText("READING", { logCount: 3, cycleCount: 1 }), "하루 기록 3개도 함께 지워지고 되돌릴 수 없습니다.");
  assert.equal(removeBookText("READING", { logCount: 3, cycleCount: 2 }), "하루 기록 3개와 완독 기록도 함께 지워지고 되돌릴 수 없습니다.");
  assert.equal(removeBookText("WISH", { logCount: 0, cycleCount: 0 }), "아직 남긴 기록이 없어 서재에서만 빠집니다.");
});

// ---- 읽고 싶은 책 담기 (#135) ----
check("담기 상태: 이번에 담음 > 담는 중 > 이미 있음 > 담을 수 있음", () => {
  const none = new Set<number>();
  const shelf = [
    { itemId: 1, status: "DONE" as const },
    { itemId: null, status: "READING" as const },
  ];
  assert.deepEqual(wishAddState(9, shelf, none, none), { kind: "ready" });
  assert.deepEqual(wishAddState(9, shelf, new Set([9]), none), { kind: "pending" });
  assert.deepEqual(wishAddState(1, shelf, none, none), { kind: "in-shelf", status: "DONE" });
  // 담은 직후 목록을 다시 받으면 WISH로 들어 있고, 다시 받는 동안은 담는 중이기도 하다
  const after = [...shelf, { itemId: 9, status: "WISH" as const }];
  assert.deepEqual(wishAddState(9, after, new Set([9]), new Set([9])), { kind: "added" });
  assert.deepEqual(wishAddState(9, after, new Set([9]), none), { kind: "pending" });
});

check("담기 글자: 이미 있는 책은 상태마다 다르게 보인다", () => {
  assert.equal(wishAddText({ kind: "ready" }), "담기");
  assert.equal(wishAddText({ kind: "pending" }), "담는 중…");
  assert.equal(wishAddText({ kind: "added" }), "담았습니다");
  const texts = SHELF_ORDER.map((status) => wishAddText({ kind: "in-shelf", status }));
  assert.deepEqual(texts, ["읽는 중", "잠시 멈춤", "완독한 책", "담아 둔 책"]);
});

check("상태 바로 반영 (#142): 그 책만 새 상태로, 한 상태 목록에서는 빠지고, 받은 목록은 고치지 않는다", () => {
  const list = [1, 2].map((userBookId) => ({ userBookId, status: "READING", currentCycle: "읽는 중", title: `책 ${userBookId}` }));
  const before = structuredClone(list);
  const done = { userBookId: 1, status: "DONE", currentCycle: "완독" };
  assert.deepEqual(applyStatusChange(list, done, "ALL"), [{ ...list[0], status: "DONE", currentCycle: "완독" }, list[1]]);
  assert.deepEqual(applyStatusChange(list, done, "READING"), [list[1]]);
  assert.deepEqual(applyStatusChange(list, { ...done, userBookId: 9 }, "READING"), list, "목록에 없는 책");
  assert.deepEqual(list, before);
});

console.log(`\n${passed}개 확인 통과`);
