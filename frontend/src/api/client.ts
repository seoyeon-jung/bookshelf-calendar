import { appConnection } from "../native/connection.ts";

export class ApiError extends Error {
  status: number;
  /** 서버 ErrorResponse의 code (예: BOOK_SEARCH_RATE_LIMITED). 화면은 status가 아니라 code로 분기한다 */
  code?: string;

  constructor(status: number, message: string, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

/** 서버 공통 오류 응답 {"status", "code", "message"}이면 code·message를 담고, 아니면 본문 텍스트를 메시지로 쓴다 */
async function toApiError(res: Response): Promise<ApiError> {
  const text = await res.text();
  try {
    const body: unknown = JSON.parse(text);
    if (
      typeof body === "object" &&
      body !== null &&
      "code" in body &&
      "message" in body &&
      typeof body.code === "string" &&
      typeof body.message === "string"
    ) {
      return new ApiError(res.status, body.message, body.code);
    }
  } catch {
    // JSON이 아니면 아래에서 텍스트 그대로
  }
  return new ApiError(res.status, text);
}

// 서버(Spring Security)가 내려주는 CSRF 토큰 쿠키와, 상태 변경 요청에 되돌려 보낼 헤더 이름
const CSRF_COOKIE = "XSRF-TOKEN";
const CSRF_HEADER = "X-XSRF-TOKEN";
const SAFE_METHODS = ["GET", "HEAD", "OPTIONS"];

function readCookie(name: string): string | undefined {
  const prefix = `${name}=`;
  const found = document.cookie
    .split("; ")
    .find((cookie) => cookie.startsWith(prefix));
  return found ? decodeURIComponent(found.slice(prefix.length)) : undefined;
}

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers);
  if (!headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  const method = (init?.method ?? "GET").toUpperCase();
  if (!SAFE_METHODS.includes(method)) {
    const token = readCookie(CSRF_COOKIE);
    if (token) headers.set(CSRF_HEADER, token);
  }

  // init을 먼저 펼치고 credentials·headers를 뒤에 둬서, init.headers가 합친 헤더를 덮어쓰지 않게 한다
  const request: RequestInit = { ...init, credentials: "include", headers };
  const app = appConnection();
  const res = await (app ? app.fetch(`/api${path}`, request) : fetch(`/api${path}`, request));
  if (!res.ok) throw await toApiError(res);
  return res.status === 204 ? (undefined as T) : res.json();
}

/**
 * 로그아웃 (#87). Spring Security의 POST /logout은 /api 아래가 아니라서 api()를 쓰지 않고,
 * 같은 CSRF 쿠키 → 헤더 규칙으로 직접 보낸다. 성공은 204, 실패하면 ApiError를 던진다.
 */
export async function logout(): Promise<void> {
  const app = appConnection();
  if (app) {
    const res = await app.logout();
    if (!res.ok) throw await toApiError(res);
    return;
  }
  const headers = new Headers();
  const token = readCookie(CSRF_COOKIE);
  if (token) headers.set(CSRF_HEADER, token);
  const res = await fetch("/logout", { method: "POST", credentials: "include", headers });
  if (!res.ok) throw await toApiError(res);
}
