/**
 * 공유 이미지 배치 계산 확인 스크립트 (#54, #104, #141 세운 책·여러 장. 테스트 도구 없이 Node 내장 assert만 사용)
 * 실행: cd frontend && node scripts/check-share-image.ts
 * canvas 없이 배치(좌표·크기)만 검사한다. 글자 폭은 "글자 수 × 글자 크기"인 가짜 측정 함수로 잰다.
 * 실패하면 assert 에러로 종료 코드 1이 된다. 도서 제목은 출력하지 않는다 (가짜 제목만 쓴다).
 */
import assert from "node:assert/strict";
import {
  CANVAS_SIZE,
  SAFE_BOTTOM,
  SAFE_TOP,
  TITLE_MIN,
  fitOwnerLine,
  fitStatValue,
  layoutShareImage,
  shareFileName,
  shareStats,
  spineColorIndex,
  textBounds,
  titleColumns,
  type Rect,
  type ShareInput,
  type ShareLayout,
  type SharePage,
  type SpineSizes,
  type TextBox,
} from "../src/shelf/shareImageLayout.ts";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  passed++;
  console.log(`ok - ${name}`);
}

/** 가짜 측정: 글자(코드 포인트) 하나 = 글자 크기 */
const measure = (text: string, fontPx: number) => Array.from(text).length * fontPx;

const LONG_TITLE = "아주아주아주긴가짜제목입니다아주아주아주긴가짜제목입니다";
const NICK_50 = "가나다라마바사아자차".repeat(5);

let seq = 0;
function book(month: number, title: string | null = "가짜 제목"): ShareInput["someday"][number] {
  seq++;
  return {
    userBookId: seq,
    cycleNo: 1,
    title,
    color: `spine-${(seq % 6) + 1}`,
    heightLevel: ((seq % 4) + 1) as 1 | 2 | 3 | 4,
    finishedAt: `2026-${String(month).padStart(2, "0")}-01`,
    finishedPrecision: "MONTH",
    bookInfoUnavailableReason: null,
    detailUrl: null,
    spineUrl: null,
    coverUrl: null,
    lengthMm: null,
    thicknessMm: null,
  };
}

const books = (n: number, month: number, title?: string | null) => Array.from({ length: n }, () => book(month, title));

function input(opts: { perMonth?: (month: number) => number; someday?: number; reading?: number; title?: string | null }): ShareInput {
  const months = Array.from({ length: 12 }, (_, i) => ({
    month: i + 1,
    books: books(opts.perMonth?.(i + 1) ?? 0, i + 1, opts.title),
  }));
  const someday = books(opts.someday ?? 0, 1, opts.title);
  const counts = months.map((m) => m.books.length);
  const most = Math.max(...counts);
  return {
    year: 2026,
    months,
    someday,
    reading: books(opts.reading ?? 0, 12, opts.title),
    summary: {
      totalFinished: counts.reduce((a, b) => a + b, 0) + someday.length,
      mostReadMonths: most === 0 ? [] : months.filter((m) => m.books.length === most).map((m) => m.month),
      mostReadCount: most,
      rereadBooks: 0,
    },
    attribution: { text: "도서 정보 제공: 예스24", url: "https://www.yes24.com" },
  };
}

/** 총 n권을 12달에 고르지 않게 나눈다 (7월이 가장 많다) */
const WEIGHTS = [2, 1, 3, 1, 2, 3, 6, 5, 2, 1, 3, 1];
function spread(n: number): (month: number) => number {
  const counts = WEIGHTS.map((w) => Math.floor((n * w) / 30));
  counts[6] += n - counts.reduce((a, b) => a + b, 0);
  return (month) => counts[month - 1];
}

const right = (r: Rect) => r.x + r.w;
const bottom = (r: Rect) => r.y + r.h;
const inside = (inner: Rect, outer: Rect) =>
  inner.x >= outer.x - 1e-6 && inner.y >= outer.y - 1e-6 && right(inner) <= right(outer) + 1e-6 && bottom(inner) <= bottom(outer) + 1e-6;
const overlaps = (a: Rect, b: Rect) =>
  a.x < right(b) - 1e-6 && b.x < right(a) - 1e-6 && a.y < bottom(b) - 1e-6 && b.y < bottom(a) - 1e-6;
const tb = (box: TextBox) => textBounds(box, measure);
const allShelves = (l: ShareLayout) => l.pages.flatMap((p) => p.shelves);
const allBooks = (l: ShareLayout) => allShelves(l).flatMap((s) => s.books);

const SAFE: Rect = { x: 0, y: SAFE_TOP, w: CANVAS_SIZE.width, h: CANVAS_SIZE.height - SAFE_TOP - SAFE_BOTTOM };

function headTexts(p: SharePage): TextBox[] {
  const head = p.head ? [p.head.year, ...p.head.owner, ...p.head.stats.flatMap((s) => [s.label, s.value])] : [];
  return [p.logo.text, ...(p.pageLabel ? [p.pageLabel] : []), ...head];
}

/** 어떤 데이터든 지켜야 하는 규칙 */
function assertLayout(data: ShareInput, l: ShareLayout, name: string) {
  // 모든 책이 달 순서대로 정확히 한 번 (12월은 지금 읽는 책이 뒤)
  const expected = [
    ...data.months.flatMap((m) => [...m.books, ...(m.month === 12 ? data.reading : [])]),
    ...data.someday,
  ].map((b) => b.userBookId);
  assert.deepEqual(allBooks(l).map((b) => b.userBookId), expected, `${name}: 책 누락·중복·순서`);

  assert.ok(new Set(allBooks(l).map((b) => b.h)).size <= 1, `${name}: 책 높이가 모두 같다`);

  l.pages.forEach((p, i) => {
    const at = `${name} ${i + 1}장`;
    assert.equal(p.head !== null, i === 0, `${at}: 큰 머리말은 첫 장만`);
    assert.ok(p.shelves.length > 0, `${at}: 빈 장`);

    // 가림 영역 밖, 머리말 < 틀 < 하단, 문구끼리 겹치지 않음
    const texts = [...headTexts(p), p.footer, p.attribution];
    for (const r of [p.logo.icon, p.frame, ...texts.map(tb)]) assert.ok(inside(r, SAFE), `${at}: 가림 영역 침범`);
    for (const r of [p.logo.icon, ...headTexts(p).map(tb)]) assert.ok(bottom(r) <= p.frame.y, `${at}: 머리말이 틀과 겹침`);
    for (const t of [p.footer, p.attribution]) assert.ok(tb(t).y >= bottom(p.frame), `${at}: 하단 문구가 틀과 겹침`);
    const boxes = [p.logo.icon, ...texts.map(tb)];
    boxes.forEach((a, x) => boxes.slice(x + 1).forEach((b, y) => assert.ok(!overlaps(a, b), `${at}: 문구 겹침 ${x}·${x + 1 + y}`)));

    // 칸(달 + 소품): 틀 안, 서로 겹치지 않음. 달 이름은 칸 바로 아래 틀 위
    const cells = [...p.shelves.map((s) => s.body), ...p.decors.map((c) => c.body)];
    cells.forEach((a, x) => {
      assert.ok(inside(a, p.frame), `${at}: 칸이 틀 밖`);
      cells.slice(x + 1).forEach((b) => assert.ok(!overlaps(a, b), `${at}: 칸 겹침`));
    });
    for (const s of p.shelves) {
      assert.ok(inside(tb(s.label), p.frame), `${at} ${s.key}: 달 이름이 틀 밖`);
      for (const c of cells) assert.ok(!overlaps(tb(s.label), c), `${at} ${s.key}: 달 이름이 칸과 겹침`);
      for (const o of p.shelves) if (o !== s) assert.ok(!overlaps(tb(s.label), tb(o.label)), `${at} ${s.key}·${o.key}: 달 이름끼리 겹침`);
    }
    for (const c of p.decors) assert.ok(inside(c.decor.rect, c.body), `${at}: 소품이 칸 밖`);

    p.shelves.forEach((s) => {
      if (s.keeper) assert.ok(inside(s.keeper.rect, s.body), `${at} ${s.key}: 띠 동물이 칸 밖`);
      s.books.forEach((b, n) => {
        assert.ok(inside(b, s.body), `${at} ${s.key}: 책이 칸 밖`);
        if (b.bookmark) assert.ok(inside(b.bookmark, s.body), `${at} ${s.key}: 책갈피가 칸 밖`);
        if (n > 0) assert.ok(b.x >= right(s.books[n - 1]), `${at} ${s.key}: 책끼리 겹침`);
        if (!b.spineUrl) assert.ok(b.w <= b.h * 0.15, `${at} ${s.key}: 색 책이 실제 책등보다 두꺼움`);
        if (b.title) {
          const { box, fontPx, chars } = b.title;
          assert.ok(fontPx >= TITLE_MIN, `${at} ${s.key}: 글자가 하한 아래`);
          if (b.bookmark) assert.ok(!overlaps(b.bookmark, box), `${at} ${s.key}: 책갈피가 제목을 가림`);
          assert.ok(inside(box, b), `${at} ${s.key}: 제목 자리가 책 밖`);
          for (const c of chars) {
            const glyph = { x: c.x - fontPx / 2, y: c.y - fontPx * 0.49, w: fontPx, h: fontPx * 0.98 };
            assert.ok(inside(glyph, box), `${at} ${s.key}: 글자가 제목 자리 밖`);
          }
        }
      });
    });
  });

  // 끊긴 달: 뒤쪽만 이어진 칸, 어느 쪽에도 1권만 남지 않음
  const shelves = allShelves(l);
  shelves.forEach((s, i) => {
    assert.equal(s.continued, i > 0 && shelves[i - 1].key === s.key, `${name} ${s.key}: 이어서 표시`);
    if (s.label.text.endsWith(" 이어서")) assert.ok(s.continued, `${name} ${s.key}: 이어서 문구`);
    if (s.continued) {
      assert.ok(s.books.length >= 2 && shelves[i - 1].books.length >= 2, `${name} ${s.key}: 1권만 남게 끊김`);
    }
  });
}

const layout = (data: ShareInput, nickname?: string | null, spines?: SpineSizes) => layoutShareImage(data, measure, nickname, spines);

/** 책마다 책등 이미지 주소를 붙인다. skip번째마다 이미지를 못 불러온 책으로 둔다 (비율은 실제 책등처럼 0.06~0.19) */
function withSpines(data: ShareInput, skip: number): SpineSizes {
  const sizes = new Map<string, { width: number; height: number }>();
  [...data.months.flatMap((m) => m.books), ...data.someday, ...data.reading].forEach((b, i) => {
    b.spineUrl = `spine:${b.userBookId}`;
    if (i % skip !== skip - 1) sizes.set(b.spineUrl, { width: 25 + ((i * 7) % 50), height: 400 });
  });
  return sizes;
}

check("장 수: 30권 1장, 60권 2장, 100권 3장 안. 규칙도 모두 지킴", () => {
  for (const [n, pages] of [[12, 1], [30, 1], [60, 2], [100, 3]]) {
    const data = input({ perMonth: spread(n) });
    assert.equal(data.summary.totalFinished, n);
    const l = layout(data, "책벌레");
    assertLayout(data, l, `${n}권`);
    assert.ok(l.pages.length <= pages, `${n}권: ${l.pages.length}장`);
  }
});

check("0~200권 + 달 모름 + 읽는 중: 책 누락·중복·1권 분할 없음, 글자 하한, 가림 영역 밖", () => {
  for (let n = 0; n <= 200; n++) {
    for (const [someday, reading] of [[0, 0], [1, 10], [n % 40, n % 11]]) {
      const data = input({ perMonth: spread(n), someday, reading, title: n % 2 ? LONG_TITLE : "가짜 제목" });
      assertLayout(data, layout(data, NICK_50), `${n}+${someday}+${reading}`);
    }
  }
});

check("책등 이미지(#161): 비율대로 폭을 정하고, 못 불러온 책만 색 책 + 제목. 0~200권 모두 규칙을 지킴", () => {
  for (let n = 0; n <= 200; n++) {
    for (const [someday, reading] of [[0, 0], [n % 40, n % 11]]) {
      const data = input({ perMonth: spread(n), someday, reading, title: n % 2 ? LONG_TITLE : "가짜 제목" });
      const spines = withSpines(data, 3);
      const l = layout(data, NICK_50, spines);
      assertLayout(data, l, `책등 ${n}+${someday}+${reading}`);
      for (const b of allBooks(l)) {
        const size = spines.get(`spine:${b.userBookId}`);
        assert.equal(b.spineUrl !== null, size !== undefined);
        assert.equal(b.title !== null, size === undefined, "책등 이미지 위에는 제목을 쓰지 않는다");
        if (size) assert.ok(Math.abs(b.w - (b.h * size.width) / size.height) <= 0.5, "비율");
      }
    }
  }
});

check("한 달에 몰린 경우: 100권도 '+N' 없이 모두 그림", () => {
  for (const month of [1, 7, 12]) {
    const data = input({ perMonth: (m) => (m === month ? 100 : 0), someday: 3 });
    assertLayout(data, layout(data), `${month}월 100권`);
  }
});

check("책이 적으면 한 장을 채우고, 많을 때보다 책이 크다. 장 번호 없음", () => {
  const few = layout(input({ perMonth: () => 1 }));
  assert.equal(few.pages.length, 1);
  assert.equal(few.pages[0].pageLabel, null);
  assert.deepEqual(few.pages[0].shelves.map((s) => s.key), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
  const many = layout(input({ perMonth: spread(100) }));
  assert.ok(allBooks(few)[0].h > allBooks(many)[0].h);
  // 한 장이면 틀이 하단 문구 바로 위까지 온다 (0권·1권·12권·30권)
  for (const n of [0, 1, 12, 30]) {
    const l = layout(input({ perMonth: spread(n) }));
    assert.ok(bottom(l.pages[0].frame) > CANVAS_SIZE.height - SAFE_BOTTOM - 80, `${n}권`);
  }
});

check("달을 모르는 책(#104 A안): 12월 뒤 '언젠가' 칸에 그려 숫자와 그림의 권수가 같다. 없으면 칸도 없다", () => {
  const data = input({ perMonth: (m) => (m === 3 ? 2 : 0), someday: 5 });
  const l = layout(data);
  const last = allShelves(l).at(-1)!;
  assert.equal(last.key, "someday");
  assert.equal(last.label.text, "언젠가");
  assert.equal(allShelves(l).filter((x) => x.key === "someday").flatMap((x) => x.books).length, 5);
  assert.equal(l.pages[0].head!.stats[0].value.text, `${allBooks(l).length}권`);
  assert.ok(allShelves(layout(input({ perMonth: () => 1 }))).every((s) => s.key !== "someday"));
});

check("다시 읽은 책은 금색, 지금 읽는 책은 12월 뒤에 책갈피, 빈 달만 띠 동물", () => {
  const data = input({ perMonth: (m) => (m === 3 || m === 12 ? 2 : 0), reading: 2 });
  data.months[2].books[1].cycleNo = 2;
  const shelves = allShelves(layout(data));
  const booksOf = (key: number) => shelves.filter((s) => s.key === key).flatMap((s) => s.books);
  assert.deepEqual(booksOf(3).map((b) => b.reread), [false, true]);
  assert.deepEqual(booksOf(12).map((b) => b.bookmark !== null), [false, false, true, true]);
  for (const s of shelves) assert.equal(s.keeper !== null, s.books.length === 0, `${s.key}월`);
  assert.equal(shelves[0].keeper?.kind, "rat");
});

check("장 번호: 첫 장 '1/3', 둘째 장부터 닉네임 제목과 함께. 긴 닉네임은 말줄임", () => {
  const data = input({ perMonth: spread(250) });
  const total = layout(data).pages.length;
  assert.ok(total >= 3);
  assert.deepEqual(layout(data, "책벌레").pages.map((p) => p.pageLabel?.text), Array.from({ length: total }, (_, i) => (i === 0 ? `1/${total}` : `책벌레의 2026 책장 ${i + 1}/${total}`)));
  assert.equal(layout(data).pages[1].pageLabel?.text, `나의 2026 책장 2/${total}`);
  assert.ok(layout(data, NICK_50).pages[1].pageLabel?.text.endsWith(`…의 2026 책장 2/${total}`));
});

check("세로 제목: 들어가면 한 줄, 넘치면 두 줄, 그래도 넘치면 말줄임. 제목이 없으면 색 책만", () => {
  const text = (title: string, room: number, columns = 2) => titleColumns(title, room, 10, columns).map((c) => c.join(""));
  assert.deepEqual(text("짧은책", 40), ["짧은책"]);
  assert.deepEqual(text("가나다라마바", 40), ["가나다라", "마바"]);
  assert.deepEqual(text("가나다라마바사아자", 40), ["가나다라", "마바사…"]);
  assert.deepEqual(text("가나다라 마바", 40), ["가나다라", "마바"], "둘째 줄은 빈칸으로 시작하지 않는다");
  assert.deepEqual(text("😀😀😀😀😀", 40, 1), ["😀😀😀…"], "이모지를 쪼개지 않는다");
  for (const none of [null, "", "   "]) {
    assert.ok(allBooks(layout(input({ perMonth: () => 1, title: none }))).every((b) => b.title === null));
  }
});

check("숫자 2개: 일반·동률·달 모름만·0권, 긴 값은 글자를 줄이고 그래도 넘치면 말줄임", () => {
  const base = { mostReadCount: 1, rereadBooks: 0 };
  assert.deepEqual(shareStats({ ...base, totalFinished: 12, mostReadMonths: [8] }), { total: "12권", mostRead: "8월" });
  assert.deepEqual(shareStats({ ...base, totalFinished: 4, mostReadMonths: [3, 11] }), { total: "4권", mostRead: "3월·11월" });
  assert.deepEqual(shareStats({ ...base, totalFinished: 2, mostReadMonths: [] }), { total: "2권", mostRead: "-" });
  assert.deepEqual(shareStats({ ...base, totalFinished: 0, mostReadMonths: [] }), { total: "0권", mostRead: "-" });
  assert.deepEqual(fitStatValue("8월", 300, 66, 36, measure), { text: "8월", fontPx: 66 });
  const tie = fitStatValue("3월·11월", 300, 66, 36, measure);
  assert.equal(tie.text, "3월·11월");
  assert.ok(tie.fontPx < 66 && measure(tie.text, tie.fontPx) <= 300);
  const all = fitStatValue("1월·2월·3월·4월·5월·6월·7월·8월", 300, 66, 36, measure);
  assert.ok(all.text.endsWith("…") && measure(all.text, all.fontPx) <= 300);
});

check("문구: 닉네임·출처·지난 해(#119)", () => {
  const data = input({ perMonth: () => 1 });
  const l = layout(data, "책벌레");
  const [page] = l.pages;
  assert.equal(l.titleText, "책벌레의 2026 책장");
  assert.deepEqual(page.head!.owner.map((t) => t.text), ["책벌레의", "책장"]);
  assert.deepEqual(page.head!.stats.map((s) => s.label.text), ["올해 꽂은 책", "가장 많이 읽은 달"]);
  assert.equal(page.logo.text.text, "독서잉");
  assert.equal(page.footer.text, "독서잉에서 나만의 2026 책장");
  assert.equal(page.attribution.text, "도서 정보: 예스24");
  assert.equal(layout({ ...data, pastYear: true }).pages[0].head!.stats[0].label.text, "꽂은 책");
  for (const empty of [null, undefined, "", "  "]) assert.equal(layout(data, empty).titleText, "나의 2026 책장");
  assert.equal(layout(data, NICK_50).titleText, `${NICK_50}의 2026 책장`, "데이터 문구는 전체 닉네임");
});

check("닉네임 줄: 길면 말줄임 + 의, 없거나 안 들어가면 '나의'", () => {
  assert.equal(fitOwnerLine("  책벌레 ", 500, 51, measure), "책벌레의");
  const long = fitOwnerLine(NICK_50, 300, 30, measure);
  assert.ok(long.endsWith("…의") && measure(long, 30) <= 300);
  assert.equal(fitOwnerLine("😀".repeat(10), 120, 30, measure), "😀😀…의", "서로게이트 쌍을 쪼개지 않음");
  assert.equal(fitOwnerLine("   ", 300, 30, measure), "나의");
  assert.equal(fitOwnerLine("책벌레", 60, 30, measure), "나의");
});

check("책 색 키 → 토큰 번호 (모르는 값은 1), 파일 이름", () => {
  assert.equal(spineColorIndex("spine-3"), 3);
  assert.equal(spineColorIndex("spine-9"), 1);
  assert.equal(spineColorIndex("#ff0000"), 1);
  assert.equal(shareFileName(2026, 1, 1), "독서잉-2026-책장.png");
  assert.equal(shareFileName(2026, 2, 3), "독서잉-2026-책장-2.png");
});

console.log(`\n${passed}개 통과`);
