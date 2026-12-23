/**
 * 도서 정보 점진 로딩 확인 스크립트 (#98, 테스트 도구 없이 Node 내장 assert만 사용)
 * 실행: cd frontend && node scripts/check-deferred-info.ts
 * 실패하면 assert 에러로 종료 코드 1이 된다.
 */
import assert from "node:assert/strict";
import {
  INFO_CHUNK_SIZE,
  chunkIds,
  fillListItem,
  fillShelfBook,
  fillYearShelf,
  infoStaleTime,
  pendingIds,
  yearShelfPendingIds,
  type InfoFields,
  type InfoFill,
  type UnavailableReason,
} from "../src/shelf/deferredInfo.ts";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  passed++;
  console.log(`ok - ${name}`);
}

/** 테스트용 도서 정보 (가짜 값) */
function info(title: string): InfoFields {
  return { title, coverUrl: `cover-${title}`, spineUrl: `spine-${title}`, length: 210, height: 18 };
}

function fill(userBookId: number, bookInfo: InfoFields | null, reason: UnavailableReason | null = null, heightLevel = 3) {
  return { userBookId, bookInfo, bookInfoUnavailableReason: reason, heightLevel } satisfies InfoFill<InfoFields>;
}

function shelfBook(userBookId: number, reason: UnavailableReason | null) {
  return {
    userBookId,
    title: reason === null ? "이미 있음" : null,
    coverUrl: null,
    spineUrl: null,
    lengthMm: null,
    thicknessMm: null,
    heightLevel: 2,
    bookInfoUnavailableReason: reason,
  };
}

check("채울 책: PENDING만, 순서 유지, 중복 제거", () => {
  const ids = pendingIds([
    { userBookId: 3, bookInfoUnavailableReason: "PENDING" },
    { userBookId: 1, bookInfoUnavailableReason: null },
    { userBookId: 2, bookInfoUnavailableReason: "NOT_FOUND" },
    { userBookId: 5, bookInfoUnavailableReason: "PENDING" },
    { userBookId: 3, bookInfoUnavailableReason: "PENDING" },
  ]);
  assert.deepEqual(ids, [3, 5]);
});

check("10권씩 나누기 (서버 한도와 같다)", () => {
  assert.equal(INFO_CHUNK_SIZE, 10);
  const ids = Array.from({ length: 23 }, (_, i) => i + 1);
  const chunks = chunkIds(ids);
  assert.deepEqual(chunks.map((c) => c.length), [10, 10, 3]);
  assert.deepEqual(chunks.flat(), ids);
  assert.deepEqual(chunkIds([]), []);
});

check("서재 항목: PENDING은 결과로 채우고, 아니면 그대로", () => {
  const fills = new Map([[1, fill(1, info("A"))], [2, fill(2, null, "NOT_FOUND")]]);
  const a = fillListItem({ userBookId: 1, bookInfo: null, bookInfoUnavailableReason: "PENDING" }, fills, false);
  assert.equal(a.bookInfo?.title, "A");
  assert.equal(a.bookInfoUnavailableReason, null);
  const b = fillListItem({ userBookId: 2, bookInfo: null, bookInfoUnavailableReason: "PENDING" }, fills, false);
  assert.equal(b.bookInfo, null);
  assert.equal(b.bookInfoUnavailableReason, "NOT_FOUND");
  const done = { userBookId: 1, bookInfo: info("원래"), bookInfoUnavailableReason: null };
  assert.equal(fillListItem(done, fills, false), done);
});

check("결과가 없는 PENDING: 채우는 중이면 PENDING, 다 끝났으면 TEMPORARY", () => {
  const item = { userBookId: 9, bookInfo: null, bookInfoUnavailableReason: "PENDING" as const };
  assert.equal(fillListItem(item, new Map(), false).bookInfoUnavailableReason, "PENDING");
  assert.equal(fillListItem(item, new Map(), true).bookInfoUnavailableReason, "TEMPORARY");
  assert.equal(fillShelfBook(shelfBook(9, "PENDING"), new Map(), true).bookInfoUnavailableReason, "TEMPORARY");
});

check("연간 책장 책: 제목·책등·판형·분량 단계를 채운다", () => {
  const fills = new Map([[1, fill(1, info("A"), null, 4)]]);
  const b = fillShelfBook(shelfBook(1, "PENDING"), fills, false);
  assert.equal(b.title, "A");
  assert.equal(b.spineUrl, "spine-A");
  assert.equal(b.coverUrl, "cover-A");
  assert.equal(b.lengthMm, 210);
  assert.equal(b.thicknessMm, 18);
  assert.equal(b.heightLevel, 4);
  assert.equal(b.bookInfoUnavailableReason, null);
});

check("연간 책장: 채울 순서는 1월→12월→달 모름→읽는 중, 재독 중복 제거, 선반 구성은 그대로", () => {
  const shelf = {
    year: 2026,
    months: [
      { month: 1, books: [shelfBook(1, "PENDING"), shelfBook(2, null)] },
      { month: 2, books: [shelfBook(3, "PENDING"), shelfBook(1, "PENDING")] },
    ],
    someday: [shelfBook(4, "PENDING")],
    reading: [shelfBook(5, "PENDING")],
  };
  assert.deepEqual(yearShelfPendingIds(shelf), [1, 3, 4, 5]);

  const filled = fillYearShelf(shelf, new Map([[1, fill(1, info("A"))], [5, fill(5, info("E"))]]), false);
  assert.equal(filled.year, 2026);
  assert.deepEqual(filled.months.map((m) => m.books.map((b) => b.userBookId)), [[1, 2], [3, 1]]);
  assert.equal(filled.months[0].books[0].title, "A");
  // 재독으로 두 선반에 있는 같은 책도 함께 채워진다
  assert.equal(filled.months[1].books[1].title, "A");
  assert.equal(filled.months[1].books[0].bookInfoUnavailableReason, "PENDING");
  assert.equal(filled.reading[0].title, "E");
  assert.equal(filled.months[0].books[1].title, "이미 있음");
});

check("묶음 결과 보관: 실패(TEMPORARY)가 섞이면 0, 아니면 그대로 (#98 리뷰)", () => {
  const fresh = 30 * 60_000;
  assert.equal(infoStaleTime([fill(1, info("A")), fill(2, null, "NOT_FOUND")], fresh), fresh);
  assert.equal(infoStaleTime([fill(1, info("A")), fill(2, null, "TEMPORARY")], fresh), 0);
  assert.equal(infoStaleTime([], fresh), fresh);
  assert.equal(infoStaleTime(undefined, fresh), fresh);
});

console.log(`\n${passed}개 확인 통과`);
