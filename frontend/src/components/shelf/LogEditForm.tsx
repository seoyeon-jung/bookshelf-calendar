import { useState } from "react";
import type { CalendarSpine } from "../../api/calendar";
import { logEditErrorMessage } from "../../api/errorMessage";
import { useDeleteLog, useUpdateLog } from "../../api/useEditLog";
import {
  logDraftErrorMessage,
  logDraftFromLog,
  validateLogDraft,
  type LogDraft,
} from "../../shelf/logForm";
import { LogFields } from "../log/LogFields";
import styles from "./LogEditForm.module.css";

type LogEditFormProps = {
  spine: CalendarSpine;
  /** 저장·지우기가 끝났을 때 (날짜 시트 목록으로 돌아간다) */
  onDone: () => void;
  /** 저장하지 않고 목록으로 돌아가기 */
  onBack: () => void;
};

/**
 * 날짜 시트(#61)에서 기록 하나를 눌렀을 때의 쪽수·메모 고치기·지우기 (#73).
 * 입력 칸은 기록 화면(#68) 시트와 같은 모양·규칙(validateLogDraft)이다. 날짜와 책은 바꾸지 않는다 (서버 규칙과 같음).
 * 지우기는 시트 안에서 한 번 더 확인한다 (window.confirm 대신: 문구·터치 영역을 정할 수 있다)
 */
export function LogEditForm({ spine, onDone, onBack }: LogEditFormProps) {
  const [draft, setDraft] = useState<LogDraft>(() => logDraftFromLog(spine));
  const [draftError, setDraftError] = useState<string | null>(null);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const update = useUpdateLog();
  const remove = useDeleteLog();
  const pending = update.isPending || remove.isPending;
  const serverError = update.error ?? remove.error;

  const change = (patch: Partial<LogDraft>) => {
    setDraft((d) => ({ ...d, ...patch }));
    setDraftError(null);
  };

  const save = () => {
    const result = validateLogDraft(draft);
    if (!result.ok) {
      setDraftError(logDraftErrorMessage(result.error));
      return;
    }
    remove.reset();
    update.mutate({ logId: spine.logId, body: result.content }, { onSuccess: onDone });
  };

  const confirmDelete = () => {
    update.reset();
    remove.mutate(spine.logId, { onSuccess: onDone });
  };

  return (
    <div className={styles.form}>
      <p className={styles.book}>{spine.title ?? "도서 정보를 불러오지 못했습니다"}</p>
      <LogFields
        draft={draft}
        onChange={change}
        hint="시작 쪽과 끝 쪽을 모두 적으면 그날 읽은 쪽수가 표시됩니다. 날짜와 책은 바꿀 수 없습니다."
      />

      {(draftError ?? serverError) && (
        <p className={styles.error} role="alert">
          {draftError ?? logEditErrorMessage(serverError)}
        </p>
      )}

      <div className={styles.actions}>
        <button type="button" className={styles.primary} disabled={pending} onClick={save}>
          {update.isPending ? "저장하는 중…" : "저장"}
        </button>
        <button type="button" className={styles.button} disabled={pending} onClick={onBack}>
          목록으로
        </button>
      </div>

      {confirmingDelete ? (
        <div className={styles.confirm}>
          <p className={styles.confirmText}>이 날 기록을 지울까요?</p>
          <div className={styles.actions}>
            <button type="button" className={styles.danger} disabled={pending} onClick={confirmDelete}>
              {remove.isPending ? "지우는 중…" : "지우기"}
            </button>
            <button type="button" className={styles.button} disabled={pending} onClick={() => setConfirmingDelete(false)}>
              취소
            </button>
          </div>
        </div>
      ) : (
        <button type="button" className={styles.dangerText} disabled={pending} onClick={() => setConfirmingDelete(true)}>
          이 기록 지우기
        </button>
      )}
    </div>
  );
}
