import { ApiError } from "./client";

/** 로그인 페이지 (Spring Security OAuth2, registrationId = kakao). /oauth2는 vite 프록시로 서버에 간다 */
export const LOGIN_URL = "/oauth2/authorization/kakao";

export function isUnauthorized(error: unknown): boolean {
  return error instanceof ApiError && error.code === "UNAUTHORIZED";
}

/**
 * ApiError.code를 화면 문구로 바꾼다. 서버 message를 그대로 쓰지 않는 이유:
 * 서버가 꺼져 있으면 프록시 오류 본문(HTML·텍스트)이 message에 들어와 화면에 노출될 수 있다.
 */
export function errorMessage(error: unknown): string {
  const code = error instanceof ApiError ? error.code : undefined;
  switch (code) {
    case "BOOK_SEARCH_RATE_LIMITED":
      return "검색 요청이 많습니다. 잠시 후 다시 시도해 주세요.";
    case "BOOK_SEARCH_UNAVAILABLE":
      return "도서 정보를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.";
    case "INVALID_REQUEST":
      return "검색어를 확인해 주세요.";
    case "UNAUTHORIZED":
      return "로그인이 필요합니다.";
    default:
      return "일시적인 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.";
  }
}

/**
 * 빠른 등록(올해 읽은 책 꽂기) 실패 문구. 이 화면에서 뜻이 다른 코드만 여기서 정하고 나머지는 errorMessage로 넘긴다.
 * 서버에 닿지 못한 경우(fetch 자체 실패)는 ApiError가 아니라 TypeError로 온다.
 */
export function quickDoneErrorMessage(error: unknown): string {
  if (error instanceof TypeError) {
    return "네트워크에 연결할 수 없습니다. 연결을 확인한 뒤 다시 시도해 주세요.";
  }
  const code = error instanceof ApiError ? error.code : undefined;
  switch (code) {
    case "ALREADY_IN_SHELF":
      return "이미 서재에 있는 책입니다. 서재에서 상태를 바꿔 주세요.";
    case "BOOK_NOT_FOUND":
      return "도서 정보를 찾을 수 없습니다. 다른 책을 골라 주세요.";
    case "INVALID_REQUEST":
      return "입력한 내용을 확인해 주세요.";
    case "INVALID_CSRF_TOKEN":
      return "요청이 만료되었습니다. 새로고침 후 다시 시도해 주세요.";
    default:
      return errorMessage(error);
  }
}
