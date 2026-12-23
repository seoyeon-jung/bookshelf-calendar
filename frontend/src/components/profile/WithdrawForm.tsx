import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { quickDoneErrorMessage } from "../../api/errorMessage";
import { withdraw } from "../../api/me";
import { runWithdraw } from "../../api/withdraw";
import styles from "./WithdrawForm.module.css";

/** 회원 탈퇴 시트 내용 (#124): 지워지는 것 안내 → 확인 체크 → 탈퇴. 되돌릴 수 없어서 체크해야 버튼이 눌린다 */
export function WithdrawForm({ onCancel }: { onCancel: () => void }) {
  const [agreed, setAgreed] = useState(false);
  const queryClient = useQueryClient();
  const mutation = useMutation({
    mutationFn: () =>
      runWithdraw({
        withdraw,
        clearCache: () => queryClient.clear(),
        notify: (message) => window.alert(message),
        // 로그아웃과 같이 페이지를 새로 열어 시작 화면으로 보낸다
        navigate: (to) => window.location.replace(to),
      }),
  });
  // 성공한 뒤 시작 화면이 열리기 전에 다시 눌리지 않게 한다
  const busy = mutation.isPending || mutation.isSuccess;

  return (
    <div className={styles.content}>
      <p className={styles.text}>탈퇴하면 아래 내용이 바로 지워지고 되돌릴 수 없습니다.</p>
      <ul className={styles.list}>
        <li>서재의 모든 책과 완독 기록</li>
        <li>날마다 남긴 기록, 쪽수, 메모</li>
        <li>닉네임과 카카오 로그인 연결</li>
      </ul>
      <p className={styles.hint}>기기에 저장한 공유 이미지는 지워지지 않습니다.</p>
      <label className={styles.agree}>
        <input type="checkbox" checked={agreed} disabled={busy} onChange={(e) => setAgreed(e.target.checked)} />
        <span>기록을 되돌릴 수 없다는 것을 확인했습니다</span>
      </label>
      {mutation.error && (
        <p className={styles.error} role="alert">
          {quickDoneErrorMessage(mutation.error)}
        </p>
      )}
      <div className={styles.buttons}>
        <button type="button" className={styles.cancel} disabled={busy} onClick={onCancel}>
          취소
        </button>
        <button type="button" className={styles.withdraw} disabled={!agreed || busy} onClick={() => mutation.mutate()}>
          {busy ? "탈퇴하는 중…" : "탈퇴하기"}
        </button>
      </div>
    </div>
  );
}
