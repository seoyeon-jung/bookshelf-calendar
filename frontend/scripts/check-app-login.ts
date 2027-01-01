/**
 * 앱 로그인 확인 스크립트 (#174, 테스트 도구 없이 Node 내장 assert만 사용)
 * 실행: cd frontend && node scripts/check-app-login.ts
 * 저장소·브라우저·fetch는 가짜로 바꿔 끼운다 (실제 서버를 부르지 않는다). 실패하면 assert 에러로 종료 코드 1이 된다.
 */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { ApiError, api, logout } from "../src/api/client.ts";
import { createAppLogin } from "../src/native/appLogin.ts";
import { connectApp } from "../src/native/connection.ts";
import { APP_ID, appReturnLink } from "../src/native/returnLink.ts";

let passed = 0;
async function check(name: string, fn: () => void | Promise<void>) {
  await fn();
  passed++;
  console.log(`ok - ${name}`);
}

const BASE = "https://server.example";
const RETURN = `${BASE}/app/login`;

function setup(respond: (url: string, init: RequestInit) => Response, saved: Record<string, string> = {}) {
  const store = new Map(Object.entries(saved));
  const calls: { url: string; init: RequestInit }[] = [];
  const opened: string[] = [];
  const went: string[] = [];
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return respond(url, init);
  }) as typeof fetch;
  Object.defineProperty(globalThis, "document", { value: { cookie: "" }, configurable: true, writable: true });
  const login = createAppLogin({
    base: BASE,
    store: {
      get: async (key) => store.get(key) ?? null,
      set: async (key, value) => void store.set(key, value),
      remove: async (key) => void store.delete(key),
    },
    openBrowser: async (url) => void opened.push(url),
    closeBrowser: async () => {
      throw new Error("이미 닫힘");
    },
    goTo: (path) => went.push(path),
  });
  connectApp(login);
  return { login, store, calls, opened, went };
}

const header = (init: RequestInit, name: string) => new Headers(init.headers).get(name);
const unauthorized = () => Response.json({ status: 401, code: "UNAUTHORIZED", message: "" }, { status: 401 });

await check("로그인: 시스템 브라우저에는 verifier가 아니라 해시만 보낸다", async () => {
  const { login, store, opened } = setup(() => new Response());
  await login.login();
  const verifier = store.get("verifier")!;
  assert.match(verifier, /^[A-Za-z0-9_-]{43}$/);
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  assert.deepEqual(opened, [`${BASE}/oauth2/authorization/kakao?app_challenge=${challenge}`]);
  await login.login();
  assert.notEqual(store.get("verifier"), verifier);
});

await check("돌아오면 코드와 verifier로 토큰을 받고, API에 토큰을 붙인다 (쿠키 없음)", async () => {
  const { login, store, calls, went } = setup(
    (url) => (url.endsWith("/api/app/token") ? Response.json({ token: "T1" }) : Response.json({ nickname: "독자" })),
    { verifier: "V" },
  );
  await login.handleReturn(`${RETURN}?code=C`);
  assert.equal(calls[0].url, `${BASE}/api/app/token`);
  assert.deepEqual(JSON.parse(String(calls[0].init.body)), { code: "C", verifier: "V" });
  assert.deepEqual([...store], [["token", "T1"]]);
  assert.deepEqual(went, ["/"]);

  await api("/me");
  assert.equal(calls[1].url, `${BASE}/api/me`);
  assert.equal(header(calls[1].init, "Authorization"), "Bearer T1");
  assert.equal(calls[1].init.credentials, "omit");
  assert.equal(calls[1].init.cache, "no-store");
});

await check("같은 주소가 다시 오거나 로그인을 시작하지 않았으면 무시한다", async () => {
  const { login, calls, went } = setup(() => Response.json({ token: "T1" }), { verifier: "V" });
  await login.handleReturn(`${BASE}/library`);
  await login.handleReturn(`${RETURN}?code=C`);
  await login.handleReturn(`${RETURN}?code=C`);
  assert.equal(calls.length, 1);
  assert.deepEqual(went, ["/"]);
});

await check("취소하거나 코드가 거부되면 시작 화면에 오류를 보여 주고 토큰을 남기지 않는다", async () => {
  for (const query of ["?error=login", "?code=expired"]) {
    const { login, store, went } = setup(() => new Response("{}", { status: 400 }), { verifier: "V" });
    await login.handleReturn(RETURN + query);
    assert.deepEqual(went, ["/?login=error"]);
    assert.equal(store.size, 0);
  }
});

await check("앱을 다시 켜면 저장된 토큰을 쓰고, 토큰이 없으면 서버를 부르지 않고 401", async () => {
  const kept = setup(() => Response.json({}), { token: "T2" });
  await kept.login.load();
  await api("/me");
  assert.equal(header(kept.calls[0].init, "Authorization"), "Bearer T2");

  const empty = setup(() => Response.json({}));
  await empty.login.load();
  await assert.rejects(api("/me"), (e: unknown) => e instanceof ApiError && e.code === "UNAUTHORIZED");
  assert.equal(empty.calls.length, 0);
  assert.deepEqual(empty.went, []);
});

await check("토큰이 401이면 버리고 로그인 화면으로 한 번만 간다", async () => {
  const { login, store, went } = setup(unauthorized, { token: "old" });
  await login.load();
  await Promise.allSettled([api("/me"), api("/me/books"), api("/me/calendar")]);
  assert.equal(store.size, 0);
  assert.deepEqual(went, ["/"]);
});

await check("서버 오류나 끊긴 인터넷으로는 로그아웃되지 않는다", async () => {
  const { login, store, went } = setup(() => new Response("", { status: 503 }), { token: "T" });
  await login.load();
  await assert.rejects(api("/me"));
  globalThis.fetch = async () => {
    throw new TypeError("Failed to fetch");
  };
  await assert.rejects(api("/me"));
  assert.equal(store.get("token"), "T");
  assert.deepEqual(went, []);
});

await check("로그아웃: 서버의 토큰을 지운 뒤 휴대폰에서도 지운다. 서버가 실패하면 그대로 둔다", async () => {
  const ok = setup(() => new Response(null, { status: 204 }), { token: "T" });
  await ok.login.load();
  await logout();
  assert.equal(ok.calls[0].url, `${BASE}/api/app/logout`);
  assert.equal(header(ok.calls[0].init, "Authorization"), "Bearer T");
  assert.equal(ok.store.size, 0);

  const fail = setup(() => new Response("", { status: 500 }), { token: "T" });
  await fail.login.load();
  await assert.rejects(logout());
  assert.equal(fail.store.get("token"), "T");

  const gone = setup(unauthorized, { token: "T" });
  await gone.login.load();
  await logout();
  assert.equal(gone.store.size, 0);
});

await check("웹(연결 없음)은 상대 경로와 쿠키를 그대로 쓴다", async () => {
  const { calls } = setup(() => Response.json({}));
  connectApp(null);
  await api("/me");
  assert.equal(calls[0].url, "/api/me");
  assert.equal(calls[0].init.credentials, "include");
  assert.equal(header(calls[0].init, "Authorization"), null);
});

await check("앱으로 돌아가기 주소: 우리 앱만 열고, 코드 말고는 옮기지 않는다", () => {
  const location = { protocol: "https:", host: "server.example", pathname: "/app/login" };
  assert.equal(
    appReturnLink(location, new URLSearchParams("code=a-b_c&next=https://evil.example")),
    "intent://server.example/app/login?code=a-b_c#Intent;scheme=https;package=app.doksoing;end",
  );
  assert.ok(appReturnLink(location, new URLSearchParams({ code: "x#Intent;package=evil;end" })).endsWith("package=app.doksoing;end"));
  assert.ok(!appReturnLink(location, new URLSearchParams({ code: "x#Intent;package=evil;end" })).includes("package=evil"));
  assert.match(appReturnLink(location, new URLSearchParams("error=login")), /\?error=login#Intent/);
});

await check("앱 ID가 설정 파일들과 같고, 로그인 링크는 LoginLink 한곳에만 있다", () => {
  const root = new URL("../", import.meta.url);
  assert.equal(JSON.parse(readFileSync(new URL("capacitor.config.json", root), "utf8")).appId, APP_ID);
  // 기본값이면 개발용 앱이 저장소 호출 내용(토큰)을 로그에 남긴다
  assert.equal(JSON.parse(readFileSync(new URL("capacitor.config.json", root), "utf8")).loggingBehavior, "none");
  assert.match(readFileSync(new URL("android/app/build.gradle", root), "utf8"), /applicationId ["=\s]*"app\.doksoing"/);
  const src = new URL("src/", root);
  const users = readdirSync(src, { recursive: true, encoding: "utf8" })
    .filter((f) => /\.tsx?$/.test(f) && readFileSync(new URL(f, src), "utf8").includes("LOGIN_URL"));
  assert.deepEqual(users.sort(), ["api/errorMessage.ts", "components/LoginLink.tsx"]);
});

console.log(`\n${passed}개 통과`);
