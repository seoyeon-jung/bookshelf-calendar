/**
 * 로그아웃 흐름 (#87). 확인 → POST /logout → 쿼리 캐시 비우기 → 첫 화면(/)으로 이동.
 * 브라우저·React에 묶인 동작(확인 창, 요청, 캐시, 이동, 안내)은 받아서 쓰고, 순서만 여기서 정한다 (Node 스크립트로 검사).
 */

export const LOGOUT_CONFIRM = "로그아웃하시겠습니까?";
export const LOGOUT_FAILED = "로그아웃하지 못했습니다. 다시 시도해 주세요.";

export type LogoutDeps = {
  confirm: (message: string) => boolean;
  logout: () => Promise<void>;
  clearCache: () => void;
  navigate: (to: string) => void;
  notify: (message: string) => void;
};

export type LogoutResult = "cancelled" | "done" | "failed";

export async function runLogout(deps: LogoutDeps): Promise<LogoutResult> {
  if (!deps.confirm(LOGOUT_CONFIRM)) return "cancelled";
  try {
    await deps.logout();
  } catch {
    // 실패하면 캐시·화면은 그대로 두고 안내만 한다
    deps.notify(LOGOUT_FAILED);
    return "failed";
  }
  // 다른 사용자의 데이터가 남지 않게 캐시를 모두 비운 뒤, 첫 화면으로 보낸다 (로그인 전이라 시작 화면이 나온다)
  deps.clearCache();
  deps.navigate("/");
  return "done";
}
