/**
 * 회원 탈퇴 확인 스크립트 (#124). fetch·document.cookie는 가짜로 바꿔 실제 서버를 부르지 않는다.
 * 실행: cd frontend && node scripts/check-withdraw.ts
 */
import assert from "node:assert/strict";
import { ApiError, api } from "../src/api/client.ts";
import { KAKAO_LEFT, runWithdraw } from "../src/api/withdraw.ts";

let passed = 0;
async function check(name: string, fn: () => void | Promise<void>) {
  await fn();
  passed++;
  console.log(`ok - ${name}`);
}

async function run(result: { kakaoUnlinked: boolean } | Error) {
  const events: string[] = [];
  const error = await runWithdraw({
    withdraw: async () => {
      events.push("withdraw");
      if (result instanceof Error) throw result;
      return result;
    },
    clearCache: () => events.push("clearCache"),
    notify: (message) => events.push(`notify:${message}`),
    navigate: (to) => events.push(`navigate:${to}`),
  }).then(
    () => null,
    (e: unknown) => e,
  );
  return { events, error };
}

await check("탈퇴 → 캐시 비우기 → 첫 화면 (안내 없음)", async () => {
  const { events, error } = await run({ kakaoUnlinked: true });
  assert.equal(error, null);
  assert.deepEqual(events, ["withdraw", "clearCache", "navigate:/"]);
});

await check("카카오 연결이 남았으면 알려 준 뒤 첫 화면으로", async () => {
  const { events } = await run({ kakaoUnlinked: false });
  assert.deepEqual(events, ["withdraw", "clearCache", `notify:${KAKAO_LEFT}`, "navigate:/"]);
});

await check("실패하면 캐시·화면을 그대로 두고 오류를 넘긴다 (401도 탈퇴 성공으로 보지 않는다)", async () => {
  for (const fail of [new ApiError(500, "x"), new ApiError(401, "x", "UNAUTHORIZED"), new TypeError("Failed to fetch")]) {
    const { events, error } = await run(fail);
    assert.equal(error, fail);
    assert.deepEqual(events, ["withdraw"]);
  }
});

await check("DELETE 요청에도 CSRF 토큰을 헤더로 보낸다", async () => {
  Object.defineProperty(globalThis, "document", { value: { cookie: "XSRF-TOKEN=abc" }, configurable: true });
  let init: RequestInit | undefined;
  globalThis.fetch = (async (_url: string, i: RequestInit) => {
    init = i;
    return Response.json({ kakaoUnlinked: true });
  }) as typeof fetch;
  await api("/me", { method: "DELETE" });
  assert.equal(new Headers(init?.headers).get("X-XSRF-TOKEN"), "abc");
});

console.log(`\n${passed}개 통과`);
