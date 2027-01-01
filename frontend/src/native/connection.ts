/**
 * 앱과 웹이 갈라지는 지점 (#174). 웹에서는 아무것도 연결하지 않아 원래 코드(쿠키, 상대 경로)가 그대로 돈다.
 * 앱은 시작할 때 main.tsx가 connectApp으로 한 번 연결하고, 그 뒤 API와 로그인은 여기로 온다.
 * Capacitor를 직접 쓰는 코드는 src/native/startApp.ts에만 둔다 (웹 번들에 들어가지 않게).
 */
export type AppConnection = {
  /** path는 서버 기준 경로 (예: /api/me) */
  fetch: (path: string, init: RequestInit) => Promise<Response>;
  login: () => Promise<void>;
  logout: () => Promise<Response>;
};

let connection: AppConnection | null = null;

export function connectApp(next: AppConnection | null) {
  connection = next;
}

/** 앱이면 연결, 웹이면 null */
export function appConnection(): AppConnection | null {
  return connection;
}
