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
