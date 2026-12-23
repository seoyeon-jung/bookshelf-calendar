/**
 * 회원 탈퇴 흐름 (#124). DELETE /api/me → 쿼리 캐시 비우기 → (카카오 연결이 남았으면 안내) → 첫 화면.
 * 로그아웃(logout.ts)처럼 브라우저에 묶인 동작은 받아서 쓰고 순서만 여기서 정한다. 확인은 시트에서 먼저 받는다.
 */

export const KAKAO_LEFT =
  "탈퇴가 끝났고 기록은 모두 지워졌습니다. 다만 카카오에 독서잉 연결이 남아 있을 수 있으니, 카카오계정의 연결된 서비스 목록에서 끊어 주세요.";

export type WithdrawDeps = {
  /** 실패하면 던진다. 화면은 그대로 두고 부른 쪽이 문구를 보여 준다 */
  withdraw: () => Promise<{ kakaoUnlinked: boolean }>;
  clearCache: () => void;
  notify: (message: string) => void;
  navigate: (to: string) => void;
};

export async function runWithdraw(deps: WithdrawDeps): Promise<void> {
  const { kakaoUnlinked } = await deps.withdraw();
  // 지운 기록이 화면에 남지 않게 캐시를 먼저 비운다
  deps.clearCache();
  if (!kakaoUnlinked) deps.notify(KAKAO_LEFT);
  deps.navigate("/");
}
