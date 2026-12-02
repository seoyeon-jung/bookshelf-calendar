/**
 * "지금 펼쳐둔 책" mock. GET /api/me/books?status=READING 응답의 items와 같은 모양(MyBookItem)이다.
 * API를 연결하면 useMyBooks("READING")으로 바꾼다. 실제 도서 정보 대신 가상의 제목·저자만 쓴다.
 */
import type { MyBookItem } from "../api/myBooks";
import { MOCK_BOOKS } from "./calendar";

/** 같은 시점에 READING으로 둘 수 있는 최대 권수 (도메인 규칙) */
export const READING_LIMIT = 10;

const READING_IDS = [1, 3, 4, 5];

export const MOCK_READING_NOW: MyBookItem[] = READING_IDS.map((id) => {
  const b = MOCK_BOOKS[id];
  return {
    userBookId: b.userBookId,
    status: "READING",
    addedAt: "2026-10-01T09:00:00",
    source: "CUSTOM",
    itemId: null,
    detailUrl: null,
    currentCycle: {
      cycleNo: b.cycleNo,
      startedAt: "2026-10-01",
      finishedAt: null,
      finishedPrecision: null,
    },
    bookInfo: {
      title: b.title,
      subTitle: null,
      author: b.author,
      publisher: null,
      coverUrl: null,
      spineUrl: null,
      pages: null,
      width: null,
      length: null,
      height: null,
    },
    bookInfoUnavailableReason: null,
  };
});
