import { api } from "./client";

/** 검색 결과의 책 1권. 도서 정보는 예스24 제공이라 화면에 출처를 함께 표시한다 */
export type BookSearchItem = {
  itemId: number;
  isbn13: string;
  title: string | null;
  subTitle: string | null;
  author: string | null;
  publisher: string | null;
  /** yyyy-MM-dd */
  publishDate: string | null;
  pages: number | null;
  coverUrl: string | null;
  /** 예스24 상품 상세 페이지 (책마다 출처 링크) */
  detailUrl: string;
};

/** 목록 하단 출처 표기 ("도서 정보 제공: 예스24") */
export type BookSearchAttribution = {
  text: string;
  url: string;
};

export type BookSearchResponse = {
  items: BookSearchItem[];
  page: number;
  size: number;
  hasNext: boolean;
  /** 필터 전 근사치 ("약 N건" 표시용) */
  totalCount: number;
  attribution: BookSearchAttribution;
};

export type BookSearchParams = {
  query: string;
  page?: number;
  size?: number;
};

/**
 * GET /api/books/search. 검색어 인코딩은 URLSearchParams가 UTF-8로 처리한다.
 * signal을 넘기면 이전 요청을 취소할 수 있다 (TanStack Query가 queryKey가 바뀔 때 abort).
 */
export function searchBooks(
  { query, page = 1, size = 20 }: BookSearchParams,
  signal?: AbortSignal,
): Promise<BookSearchResponse> {
  const params = new URLSearchParams({
    query,
    page: String(page),
    size: String(size),
  });
  return api<BookSearchResponse>(`/books/search?${params}`, { signal });
}
