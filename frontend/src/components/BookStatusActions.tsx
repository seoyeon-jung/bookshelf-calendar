import { useEffect, useId, useRef, useState } from "react";
import { bookPickErrorMessage } from "../api/errorMessage";
import type { UserBookStatus } from "../api/myBooks";
import { useChangeBookStatus } from "../api/useAddBook";
import { statusActions, statusChangedText, type StatusAction } from "../shelf/library";
import styles from "./BookStatusActions.module.css";

/** 상태를 바꾼 뒤 알려 줄 문구. 같은 문구가 연달아 와도 다시 포커스를 옮기도록 객체로 둔다 */
export type StatusNoticeValue = { text: string };

/**
 * 상태를 바꾼 결과 문구 (#93 리뷰 반영). 누른 버튼이 사라지면 포커스가 시트 밖으로 빠지므로
 * 새 문구가 오면 이 문구로 포커스를 옮긴다 (스크린리더가 읽고, 키보드는 시트 안에서 이어 간다).
 * 포커스로 읽히므로 role="status"는 두지 않는다 (같은 문구를 두 번 읽지 않게)
 */
export function StatusNotice({ notice }: { notice: StatusNoticeValue | null }) {
  const ref = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (notice) ref.current?.focus();
  }, [notice]);
  if (!notice) return null;
  return (
    <p ref={ref} tabIndex={-1} className={styles.notice}>
      {notice.text}
    </p>
  );
}

type BookStatusActionsProps = {
  userBookId: number;
  /** 지금 상태. 바꾼 뒤에는 목록을 다시 불러와 새 상태로 들어온다 */
  status: UserBookStatus;
  /** 스크린리더용 묶음 이름에 쓰는 책 제목. 없으면 "이 책" */
  title: string | null;
  /**
   * 바꾼 결과 문구를 부모가 보여 줄 때 넘긴다. 바꾼 뒤 이 책이 목록에서 빠지는 시트(펼쳐둔 책·그날 기록)는
   * 이 컴포넌트도 사라지므로 부모가 StatusNotice를 둔다. 없으면 이 컴포넌트 안에 보여 준다 (서재 시트)
   */
  onChanged?: (notice: StatusNoticeValue) => void;
};

/**
 * 책 상태 바꾸기 버튼 묶음 (#93, 서재 시트·달력 시트 공용). 지금 상태에서 갈 수 있는 상태만 보여 준다 (statusActions).
 * 되돌릴 수 없는 완독·다시 읽기는 한 번 더 묻는다. 실패하면 이유를 버튼 아래에 보여 준다 (10권 초과 등)
 */
export function BookStatusActions({ userBookId, status, title, onChanged }: BookStatusActionsProps) {
  const [notice, setNotice] = useState<StatusNoticeValue | null>(null);
  const mutation = useChangeBookStatus((res, req) => {
    const value = { text: statusChangedText(res.status, req.reread === true, res.currentCycle?.cycleNo ?? null) };
    if (onChanged) onChanged(value);
    else setNotice(value);
  });
  const [confirming, setConfirming] = useState<StatusAction | null>(null);
  const questionId = useId();
  const primaryRef = useRef<HTMLButtonElement>(null);
  const actionsRef = useRef<HTMLDivElement>(null);
  /** 확인을 취소했을 때만 원래 버튼으로 포커스를 돌린다 (성공했을 때는 결과 문구로 간다) */
  const refocusActions = useRef(false);

  // 누른 버튼이 확인 화면으로 바뀌면 포커스가 사라지므로 옮겨 준다
  useEffect(() => {
    if (confirming) {
      primaryRef.current?.focus();
    } else if (refocusActions.current) {
      refocusActions.current = false;
      actionsRef.current?.querySelector("button")?.focus();
    }
  }, [confirming]);

  const run = (action: StatusAction) => {
    mutation.mutate(
      action.kind === "reread" ? { userBookId, reread: true } : { userBookId, status: action.target },
      { onSuccess: () => setConfirming(null) },
    );
  };
  const onPress = (action: StatusAction) => {
    setNotice(null);
    if (action.confirm) {
      mutation.reset();
      setConfirming(action);
    } else {
      run(action);
    }
  };
  const cancel = () => {
    // 확인 단계에서 실패한 뒤 취소하면 이전 에러 문구를 지운다 (리뷰 반영)
    mutation.reset();
    refocusActions.current = true;
    setConfirming(null);
  };

  return (
    <div className={styles.root} role="group" aria-label={`${title ?? "이 책"} 상태 바꾸기`}>
      {confirming?.confirm ? (
        <div className={styles.confirm}>
          <p id={questionId} className={styles.question}>
            {confirming.confirm.question}
          </p>
          <div className={styles.actions}>
            <button
              ref={primaryRef}
              type="button"
              className={`${styles.button} ${styles.primary}`}
              aria-describedby={questionId}
              disabled={mutation.isPending}
              onClick={() => run(confirming)}
            >
              {mutation.isPending ? "바꾸는 중…" : confirming.confirm.button}
            </button>
            <button type="button" className={styles.button} disabled={mutation.isPending} onClick={cancel}>
              취소
            </button>
          </div>
        </div>
      ) : (
        <div ref={actionsRef} className={styles.actions}>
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
      <StatusNotice notice={notice} />
      {mutation.isError && (
        <p className={styles.error} role="alert">
          {bookPickErrorMessage(mutation.error)}
        </p>
      )}
    </div>
  );
}
