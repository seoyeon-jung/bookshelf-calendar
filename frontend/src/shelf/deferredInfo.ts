/**
 * 도서 정보 점진 로딩 (#98). 서재·연간 책장은 deferInfo=true로 먼저 받아 바로 그리고,
 * 캐시에 없어 PENDING인 책만 GET /api/me/books/info로 10권씩 차례로 채운다 (YES24 초당 10건 제한).
 * (Node 확인 스크립트에서도 import하므로 확장자를 붙인 shelf/* 파일만 import한다)
 */

/** 한 번에 채우는 책 수. 서버 한도(ShelfQueryService.MAX_INFO_ITEMS)·YES24 초당 10건과 같다 */
export const INFO_CHUNK_SIZE = 10;

export type UnavailableReason = "NOT_FOUND" | "TEMPORARY" | "PENDING";

/** 채우기에 쓰는 도서 정보 필드 (MyBookInfo와 구조가 같으면 그대로 넘길 수 있다) */
export type InfoFields = {
  title: string | null;
  coverUrl: string | null;
  spineUrl: string | null;
  /** 세로 mm */
  length: number | null;
  /** 두께 mm */
  height: number | null;
};

/** 도서 정보 API의 책 1권 */
export type InfoFill<I> = {
  userBookId: number;
  bookInfo: I | null;
  bookInfoUnavailableReason: UnavailableReason | null;
  heightLevel: number;
};

type Pending = { userBookId: number; bookInfoUnavailableReason: UnavailableReason | null };

/** 채워야 할 책 id: PENDING인 책만, 보이는 순서대로, 중복 없이 (재독한 책은 여러 선반에 나온다) */
export function pendingIds(books: Iterable<Pending>): number[] {
  const ids: number[] = [];
  const seen = new Set<number>();
  for (const book of books) {
    if (book.bookInfoUnavailableReason !== "PENDING" || seen.has(book.userBookId)) continue;
    seen.add(book.userBookId);
    ids.push(book.userBookId);
  }
  return ids;
}

/**
 * 도서 정보 묶음 결과를 화면 캐시에 얼마나 둘지 (#98 리뷰 반영). 서버는 실패(TEMPORARY)를 캐시하지 않으므로,
 * 실패가 섞인 묶음은 바로 낡은 것으로 보고(0) 다음에 화면에 들어올 때 다시 요청한다. 아니면 freshMs
 */
export function infoStaleTime(items: { bookInfoUnavailableReason: UnavailableReason | null }[] | undefined, freshMs: number): number {
  return items?.some((item) => item.bookInfoUnavailableReason === "TEMPORARY") ? 0 : freshMs;
}

/** 앞에서부터 size권씩 나눈다 */
export function chunkIds(ids: number[], size: number = INFO_CHUNK_SIZE): number[][] {
  const chunks: number[][] = [];
  for (let i = 0; i < ids.length; i += size) chunks.push(ids.slice(i, i + size));
  return chunks;
}

/**
 * 채우기가 다 끝났는데(settled) 결과가 없는 PENDING 책(요청 실패·남의 책으로 빠짐)은 "잠시 후 다시"(TEMPORARY)로 바꾼다.
 * 끝나기 전에는 PENDING 그대로 둔다 (화면은 "불러오는 중")
 */
function unresolved<T extends Pending>(book: T, settled: boolean): T {
  return settled ? { ...book, bookInfoUnavailableReason: "TEMPORARY" } : book;
}

/** 서재 목록 항목 채우기: bookInfo·이유를 도서 정보 API 결과로 바꾼다. PENDING이 아니면 그대로 */
export function fillListItem<I, T extends Pending & { bookInfo: I | null }>(
  item: T,
  fills: ReadonlyMap<number, InfoFill<I>>,
  settled: boolean,
): T {
  if (item.bookInfoUnavailableReason !== "PENDING") return item;
  const fill = fills.get(item.userBookId);
  if (!fill) return unresolved(item, settled);
  return { ...item, bookInfo: fill.bookInfo, bookInfoUnavailableReason: fill.bookInfoUnavailableReason };
}

type ShelfBookLike = Pending & {
  title: string | null;
  coverUrl: string | null;
  spineUrl: string | null;
  lengthMm: number | null;
  thicknessMm: number | null;
  heightLevel: number;
};

/** 연간 책장 책 1권 채우기: 제목·표지·책등 이미지·판형·분량 단계를 도서 정보 API 결과로. PENDING이 아니면 그대로 */
export function fillShelfBook<T extends ShelfBookLike>(
  book: T,
  fills: ReadonlyMap<number, InfoFill<InfoFields>>,
  settled: boolean,
): T {
  if (book.bookInfoUnavailableReason !== "PENDING") return book;
  const fill = fills.get(book.userBookId);
  if (!fill) return unresolved(book, settled);
  const info = fill.bookInfo;
  return {
    ...book,
    title: info?.title ?? null,
    coverUrl: info?.coverUrl ?? null,
    spineUrl: info?.spineUrl ?? null,
    lengthMm: info?.length ?? null,
    thicknessMm: info?.height ?? null,
    heightLevel: fill.heightLevel as T["heightLevel"],
    bookInfoUnavailableReason: fill.bookInfoUnavailableReason,
  };
}

type YearShelfLike<B, R> = { months: { month: number; books: B[] }[]; someday: B[]; reading: R[] };

/** 연간 책장에서 채울 책 id: 1월 → 12월 → 달 모름 → 지금 읽는 책 (서버 조회 순서와 같다) */
export function yearShelfPendingIds<B extends Pending, R extends Pending>(shelf: YearShelfLike<B, R>): number[] {
  return pendingIds([...shelf.months.flatMap((m) => m.books), ...shelf.someday, ...shelf.reading]);
}

/** 연간 책장 전체 채우기 (선반 구성·요약은 그대로) */
export function fillYearShelf<B extends ShelfBookLike, R extends ShelfBookLike, S extends YearShelfLike<B, R>>(
  shelf: S,
  fills: ReadonlyMap<number, InfoFill<InfoFields>>,
  settled: boolean,
): S {
  return {
    ...shelf,
    months: shelf.months.map((m) => ({ ...m, books: m.books.map((b) => fillShelfBook(b, fills, settled)) })),
    someday: shelf.someday.map((b) => fillShelfBook(b, fills, settled)),
    reading: shelf.reading.map((b) => fillShelfBook(b, fills, settled)),
  };
}
