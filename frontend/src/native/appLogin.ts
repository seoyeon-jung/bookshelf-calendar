import type { AppConnection } from "./connection.ts";

/**
 * 앱 로그인과 토큰 (#174). 휴대폰 기능은 deps로 받아서, 순서와 규칙만 여기서 정한다 (Node 스크립트로 검사).
 *
 * 로그인: verifier를 만들어 보관 → 그 해시(challenge)로 시스템 브라우저에서 카카오 로그인 → 일회용 코드로 돌아옴
 * → 코드 + verifier를 보내 토큰을 받음. 주소가 새어 나가도 verifier가 없으면 토큰을 받을 수 없다.
 */
export type AppLoginDeps = {
  /** 서버 주소 (끝에 / 없음) */
  base: string;
  /** Android Keystore로 암호화하는 저장소. localStorage를 쓰지 않는다 */
  store: {
    get: (key: string) => Promise<string | null>;
    set: (key: string, value: string) => Promise<void>;
    remove: (key: string) => Promise<void>;
  };
  openBrowser: (url: string) => Promise<void>;
  closeBrowser: () => Promise<void>;
  /** 화면을 새로 연다. 이전 사용자의 상태가 남지 않는다 */
  goTo: (path: string) => void;
};

const TOKEN = "token";
const VERIFIER = "verifier";
export const RETURN_PATH = "/app/login";

function base64Url(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes)).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

async function challengeOf(verifier: string): Promise<string> {
  return base64Url(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier))));
}

const signedOut = () =>
  Response.json({ status: 401, code: "UNAUTHORIZED", message: "로그인이 필요합니다." }, { status: 401 });

export type AppLogin = AppConnection & {
  /** 저장해 둔 토큰을 읽는다. 화면을 그리기 전에 한 번 부른다 */
  load: () => Promise<void>;
  /** 시스템 브라우저에서 앱으로 돌아온 주소를 처리한다 */
  handleReturn: (url: string) => Promise<void>;
};

export function createAppLogin({ base, store, openBrowser, closeBrowser, goTo }: AppLoginDeps): AppLogin {
  let token: string | null = null;

  const forget = async () => {
    token = null;
    await store.remove(TOKEN);
  };

  const send = (path: string, init: RequestInit, bearer: string) => {
    const headers = new Headers(init.headers);
    headers.set("Authorization", `Bearer ${bearer}`);
    // 쿠키는 보내지 않고, 응답은 휴대폰에 저장하지 않는다
    return fetch(`${base}${path}`, { ...init, headers, credentials: "omit", cache: "no-store" });
  };

  return {
    async load() {
      token = await store.get(TOKEN);
    },

    async fetch(path, init) {
      const used = token;
      if (!used) return signedOut();
      const res = await send(path, init, used);
      // 만료됐거나 지워진 토큰: 버리고 로그인 화면으로. 동시에 온 다른 401은 이미 처리된 것이라 지나간다
      if (res.status === 401 && token === used) {
        await forget();
        goTo("/");
      }
      return res;
    },

    async login() {
      const verifier = base64Url(crypto.getRandomValues(new Uint8Array(32)));
      // 브라우저가 떠 있는 동안 앱이 꺼질 수 있어 메모리에만 두지 않는다
      await store.set(VERIFIER, verifier);
      await openBrowser(`${base}/oauth2/authorization/kakao?app_challenge=${await challengeOf(verifier)}`);
    },

    async handleReturn(url) {
      const { pathname, searchParams } = new URL(url);
      if (pathname !== RETURN_PATH) return;
      const verifier = await store.get(VERIFIER);
      // 로그인을 시작한 적이 없거나 이미 처리한 주소
      if (!verifier) return;
      await store.remove(VERIFIER);
      await closeBrowser().catch(() => undefined);
      const code = searchParams.get("code");
      try {
        if (!code) throw new Error("로그인 취소");
        const res = await fetch(`${base}/api/app/token`, {
          method: "POST",
          credentials: "omit",
          cache: "no-store",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ code, verifier }),
        });
        if (!res.ok) throw new Error("로그인 실패");
        const body: { token: string } = await res.json();
        await store.set(TOKEN, body.token);
        token = body.token;
      } catch {
        // 시작 화면이 "로그인하지 못했습니다"를 보여 준다 (웹과 같은 주소)
        goTo("/?login=error");
        return;
      }
      goTo("/");
    },

    async logout() {
      if (!token) return new Response(null, { status: 204 });
      const res = await send("/api/app/logout", { method: "POST" }, token);
      // 401은 서버에 이미 없는 토큰이라 로그아웃된 것과 같다
      if (!res.ok && res.status !== 401) return res;
      await forget();
      return new Response(null, { status: 204 });
    },
  };
}
