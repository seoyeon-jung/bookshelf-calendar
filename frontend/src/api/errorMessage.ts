import { dateEditErrorText } from "../shelf/finishedEdit";
import { bookPickErrorText, logEditErrorText } from "../shelf/logForm";
import { NICKNAME_RULE } from "../shelf/profile";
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

/**
 * 하루 기록(오늘 읽은 책 꽂기) 실패 문구. 서버 문구(해요체)를 쓰지 않고 code별로 합니다체 문구를 정한다.
 * 이 화면에서 뜻이 다른 코드만 여기서 정하고 나머지는 quickDoneErrorMessage(네트워크·CSRF)와 errorMessage로 넘긴다.
 */
export function logErrorMessage(error: unknown): string {
  const code = error instanceof ApiError ? error.code : undefined;
  switch (code) {
    case "LOG_ALREADY_EXISTS":
      return "이 날에 이미 기록한 책입니다. 책장의 그 날에서 고쳐 주세요.";
    case "FUTURE_READ_DATE":
      return "오늘 이후 날짜에는 기록할 수 없습니다.";
    case "FINISH_BEFORE_LAST_LOG":
      return "이 책의 마지막 기록보다 앞선 날에는 완독할 수 없습니다. 날짜를 바꾸거나 완독 체크를 빼 주세요.";
    case "READ_DATE_BEFORE_PREVIOUS_CYCLE":
      return "이전 회독을 마친 날보다 앞선 날짜입니다. 날짜를 확인해 주세요.";
    case "INVALID_LOG_STATUS":
      return "읽는 중이거나 잠시 멈춘 책에만 기록할 수 있습니다.";
    case "NOT_FOUND":
      return "서재에서 찾을 수 없는 책입니다. 새로고침해 주세요.";
    case "INVALID_REQUEST":
      return "쪽수와 메모를 확인해 주세요.";
    default:
      return quickDoneErrorMessage(error);
  }
}

/**
 * 기록 화면 검색에서 담기·읽는 중으로 바꾸기·다시 읽기 실패 문구 (#71, 합니다체).
 * 이 화면에서 정하는 코드(10권 초과 등)는 bookPickErrorText, 나머지는 quickDoneErrorMessage(네트워크·CSRF·도서 없음)로 넘긴다
 */
export function bookPickErrorMessage(error: unknown): string {
  const code = error instanceof ApiError ? error.code : undefined;
  return bookPickErrorText(code) ?? quickDoneErrorMessage(error);
}

/** 닉네임 변경 실패 문구 (#111). 네트워크·CSRF·로그인은 quickDoneErrorMessage로 넘긴다 */
export function nicknameErrorMessage(error: unknown): string {
  if (error instanceof ApiError && error.code === "INVALID_REQUEST") return NICKNAME_RULE;
  return quickDoneErrorMessage(error);
}

export function isAlreadyInShelf(error: unknown): boolean {
  return error instanceof ApiError && error.code === "ALREADY_IN_SHELF";
}

/** 기록 고치기·지우기 실패 문구 (#73, 합니다체). 이 화면 코드는 logEditErrorText, 나머지는 quickDoneErrorMessage로 넘긴다 */
export function logEditErrorMessage(error: unknown): string {
  const code = error instanceof ApiError ? error.code : undefined;
  return dateEditErrorText(code) ?? logEditErrorText(code) ?? quickDoneErrorMessage(error);
}

/** 완독한 날 고치기·읽은 날 추가 실패 문구 (#159, 합니다체) */
export function finishedEditErrorMessage(error: unknown): string {
  const code = error instanceof ApiError ? error.code : undefined;
  if (code === "NOT_FOUND") return "서재에서 찾을 수 없는 책입니다. 새로고침해 주세요.";
  if (code === "INVALID_REQUEST") return "날짜를 확인해 주세요.";
  return dateEditErrorText(code) ?? quickDoneErrorMessage(error);
}

/** 서재에서 빼기 실패 문구 (#128). 다른 기기에서 이미 뺀 책이면 404다 */
export function removeBookErrorMessage(error: unknown): string {
  if (error instanceof ApiError && error.code === "NOT_FOUND") return "이미 서재에 없는 책입니다. 새로고침해 주세요.";
  return quickDoneErrorMessage(error);
}
