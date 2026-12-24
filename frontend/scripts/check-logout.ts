/**
 * 로그아웃 확인 스크립트 (#87, 테스트 도구 없이 Node 내장 assert만 사용)
 * 실행: cd frontend && node scripts/check-logout.ts
 * fetch·document.cookie는 가짜로 바꿔 끼운다 (실제 서버를 부르지 않는다). 실패하면 assert 에러로 종료 코드 1이 된다.
 */
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { ApiError, logout } from "../src/api/client.ts";
import {
  LOGOUT_CONFIRM,
  LOGOUT_FAILED,
  runLogout,
  type LogoutDeps,
} from "../src/api/logout.ts";

let passed = 0;
async function check(name: string, fn: () => void | Promise<void>) {
  await fn();
  passed++;
  console.log(`ok - ${name}`);
}

type Call = { url: string; init: RequestInit };

/** document.cookie와 fetch를 가짜로 바꾸고, fetch 호출을 기록한다 */
function fakeBrowser(cookie: string, respond: () => Promise<Response>) {
  const calls: Call[] = [];
  Object.defineProperty(globalThis, "document", { value: { cookie }, configurable: true, writable: true });
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return respond();
  }) as typeof fetch;
  return calls;
}

/** 순서를 기록하는 가짜 의존성 */
function fakeDeps(opts: { confirm: boolean; fail?: unknown }) {
  const events: string[] = [];
  const deps: LogoutDeps = {
    confirm: (message) => {
      events.push(`confirm:${message}`);
      return opts.confirm;
    },
    logout: async () => {
      events.push("logout");
      if (opts.fail !== undefined) throw opts.fail;
    },
    clearCache: () => events.push("clearCache"),
    navigate: (to) => events.push(`navigate:${to}`),
    notify: (message) => events.push(`notify:${message}`),
  };
  return { deps, events };
}

await check("POST /logout: CSRF 쿠키 값을 X-XSRF-TOKEN 헤더로, 쿠키 포함, /api 접두어 없음", async () => {
  const calls = fakeBrowser("theme=dark; XSRF-TOKEN=abc%3D123; other=1", async () => new Response(null, { status: 204 }));
  await logout();
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, "/logout");
  assert.equal(calls[0].init.method, "POST");
  assert.equal(calls[0].init.credentials, "include");
  assert.equal(new Headers(calls[0].init.headers).get("X-XSRF-TOKEN"), "abc=123", "쿠키 값은 디코드해서 보낸다");
});

await check("POST /logout 실패(403 등)면 ApiError를 던진다", async () => {
  fakeBrowser("XSRF-TOKEN=abc", async () => new Response("Forbidden", { status: 403 }));
  await assert.rejects(logout(), (error: unknown) => error instanceof ApiError && error.status === 403);
});

await check("CSRF 쿠키가 없으면 헤더 없이 보낸다 (서버가 403으로 거절 → 실패 안내)", async () => {
  const calls = fakeBrowser("theme=dark", async () => new Response(null, { status: 403 }));
  await assert.rejects(logout());
  assert.equal(new Headers(calls[0].init.headers).has("X-XSRF-TOKEN"), false);
});

await check("확인 → 로그아웃 성공 → 캐시 비우기 → /로 이동 (이 순서, 안내 없음)", async () => {
  const { deps, events } = fakeDeps({ confirm: true });
  assert.equal(await runLogout(deps), "done");
  assert.deepEqual(events, [`confirm:${LOGOUT_CONFIRM}`, "logout", "clearCache", "navigate:/"]);
  assert.equal(LOGOUT_CONFIRM, "로그아웃하시겠습니까?");
});

await check("확인 창에서 취소하면 요청을 보내지 않는다", async () => {
  const { deps, events } = fakeDeps({ confirm: false });
  assert.equal(await runLogout(deps), "cancelled");
  assert.deepEqual(events, [`confirm:${LOGOUT_CONFIRM}`]);
});

await check("로그아웃 실패(서버 오류·네트워크)면 합니다체 안내, 캐시·화면은 그대로", async () => {
  for (const fail of [new ApiError(403, "Forbidden"), new TypeError("Failed to fetch")]) {
    const { deps, events } = fakeDeps({ confirm: true, fail });
    assert.equal(await runLogout(deps), "failed");
    assert.deepEqual(events, [`confirm:${LOGOUT_CONFIRM}`, "logout", `notify:${LOGOUT_FAILED}`]);
  }
  assert.equal(LOGOUT_FAILED, "로그아웃하지 못했습니다. 다시 시도해 주세요.");
});

await check("로그아웃 버튼은 프로필 화면에만 둔다 (#111에서 책장·서재 머리글에서 옮김)", () => {
  const src = fileURLToPath(new URL("../src", import.meta.url));
  const users = readdirSync(src, { recursive: true, encoding: "utf8" })
    .filter((file) => file.endsWith(".tsx") && readFileSync(`${src}/${file}`, "utf8").includes("<LogoutButton"))
    .map((file) => file.replaceAll("\\", "/"));
  assert.deepEqual(users, ["pages/ProfilePage.tsx"]);
});

console.log(`\n${passed}개 통과`);
