import { useState } from "react";
import { bookPickErrorMessage } from "../api/errorMessage";
import type { UserBookStatus } from "../api/myBooks";
import { useChangeBookStatus } from "../api/useAddBook";
import { statusActions, type StatusAction } from "../shelf/library";
import styles from "./BookStatusActions.module.css";

type BookStatusActionsProps = {
  userBookId: number;
  /** 지금 상태. 바꾼 뒤에는 목록을 다시 불러와 새 상태로 들어온다 */
  status: UserBookStatus;
  /** 스크린리더용 묶음 이름에 쓰는 책 제목. 없으면 "이 책" */
  title: string | null;
};

/**
 * 책 상태 바꾸기 버튼 묶음 (#93, 서재 시트·달력 시트 공용). 지금 상태에서 갈 수 있는 상태만 보여 준다 (statusActions).
 * 완독은 되돌릴 수 없어서 한 번 더 묻는다. 실패하면 이유를 버튼 아래에 보여 준다 (10권 초과 등)
 */
export function BookStatusActions({ userBookId, status, title }: BookStatusActionsProps) {
  const mutation = useChangeBookStatus();
  const [confirming, setConfirming] = useState<StatusAction | null>(null);

  const run = (action: StatusAction) => {
    mutation.mutate(
      action.kind === "reread" ? { userBookId, reread: true } : { userBookId, status: action.target },
      { onSuccess: () => setConfirming(null) },
    );
  };
  const onPress = (action: StatusAction) => {
    if (action.confirm) {
      mutation.reset();
      setConfirming(action);
    } else {
      run(action);
    }
  };

  return (
    <div className={styles.root} role="group" aria-label={`${title ?? "이 책"} 상태 바꾸기`}>
      {confirming ? (
        <div className={styles.confirm}>
          <p className={styles.question}>오늘 날짜로 완독할까요? 완독한 책은 다시 읽기로만 이어 읽을 수 있습니다.</p>
          <div className={styles.actions}>
            <button
              type="button"
              className={`${styles.button} ${styles.primary}`}
              disabled={mutation.isPending}
              onClick={() => run(confirming)}
            >
              {mutation.isPending ? "바꾸는 중…" : `${confirming.label}하기`}
            </button>
            <button
              type="button"
              className={styles.button}
              disabled={mutation.isPending}
              onClick={() => setConfirming(null)}
            >
              취소
            </button>
          </div>
        </div>
      ) : (
        <div className={styles.actions}>
          {statusActions(status).map((action) => (
            <button
              key={action.label}
              type="button"
              className={styles.button}
              disabled={mutation.isPending}
              onClick={() => onPress(action)}
            >
              {action.label}
            </button>
          ))}
        </div>
      )}
      {mutation.isError && (
        <p className={styles.error} role="alert">
          {bookPickErrorMessage(mutation.error)}
        </p>
      )}
    </div>
  );
}
