/**
 * 로그아웃 흐름 (#87). 확인 → POST /logout → 쿼리 캐시 비우기 → 책장(/)으로 이동.
 * 브라우저·React에 묶인 동작(확인 창, 요청, 캐시, 이동, 안내)은 받아서 쓰고, 순서만 여기서 정한다 (Node 스크립트로 검사).
 */

/** 로그아웃 버튼을 보이는 화면: 책장·서재 머리글에만 (올해 책장·빠른 등록·기록에는 없음) */
export const LOGOUT_PATHS = ["/", "/library"] as const;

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
  // 다른 사용자의 데이터가 남지 않게 캐시를 모두 비운 뒤, 책장으로 가서 "로그인하면…" 안내를 보이게 한다
  deps.clearCache();
  deps.navigate("/");
  return "done";
}
