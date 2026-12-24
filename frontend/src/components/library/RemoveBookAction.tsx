import { useEffect, useId, useRef, useState } from "react";
import { removeBookErrorMessage } from "../../api/errorMessage";
import type { UserBookStatus } from "../../api/myBooks";
import { useDeleteBook, useDeletePreview } from "../../api/useDeleteBook";
import { removeBookText } from "../../shelf/library";
import styles from "./RemoveBookAction.module.css";

type RemoveBookActionProps = {
  userBookId: number;
  status: UserBookStatus;
  /** 지운 직후. 부모가 시트를 닫는다 */
  onRemoved: () => void;
};

/**
 * 서재에서 빼기 (#128). 함께 지워지는 기록 수를 서버에 물어 보여 주고 한 번 더 확인한다.
 * 기록 수를 모르면 무엇을 지우는지 알릴 수 없으므로 빼기 버튼을 누를 수 없게 둔다
 */
export function RemoveBookAction({ userBookId, status, onRemoved }: RemoveBookActionProps) {
  const [confirming, setConfirming] = useState(false);
  const preview = useDeletePreview(userBookId, confirming);
  const mutation = useDeleteBook(onRemoved);
  const questionId = useId();
  const openRef = useRef<HTMLButtonElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const refocusOpen = useRef(false);

  // 누른 버튼이 확인으로 바뀌면 포커스가 사라지므로 옮긴다. 실수로 지우지 않게 취소에 둔다
  useEffect(() => {
    if (confirming) {
      cancelRef.current?.focus();
      cancelRef.current?.scrollIntoView({ block: "nearest" });
    } else if (refocusOpen.current) {
      refocusOpen.current = false;
      openRef.current?.focus();
    }
  }, [confirming]);

  if (!confirming) {
    return (
      <button ref={openRef} type="button" className={styles.open} onClick={() => setConfirming(true)}>
        서재에서 빼기
      </button>
    );
  }

  const error = mutation.error ?? preview.error;
  const cancel = () => {
    mutation.reset();
    refocusOpen.current = true;
    setConfirming(false);
  };

  return (
    <div className={styles.confirm} role="group" aria-labelledby={questionId}>
      <p id={questionId} className={styles.question}>
        이 책을 서재에서 뺄까요?
      </p>
      {error ? (
        <p className={styles.error} role="alert">
          {removeBookErrorMessage(error)}
        </p>
      ) : (
        <p className={styles.detail} aria-live="polite">
          {preview.data ? removeBookText(status, preview.data) : "함께 지워지는 기록을 확인하는 중…"}
        </p>
      )}
      <div className={styles.buttons}>
        <button ref={cancelRef} type="button" className={styles.cancel} disabled={mutation.isPending} onClick={cancel}>
          취소
        </button>
        <button
          type="button"
          className={styles.remove}
          disabled={!preview.data || mutation.isPending}
          onClick={() => mutation.mutate(userBookId)}
        >
          {mutation.isPending ? "빼는 중…" : "빼기"}
        </button>
      </div>
    </div>
  );
}
