import { useState } from "react";
import { logErrorMessage } from "../../api/errorMessage";
import type { MyBookItem } from "../../api/myBooks";
import { useCreateLogs } from "../../api/useCreateLogs";
import { finishLabel, logDraftErrorMessage, validateLogDraft, type LogDraft } from "../../shelf/logForm";
import { dayTitle } from "../../shelf/sheet";
import { LogFields } from "./LogFields";
import styles from "./RecordForm.module.css";

type RecordFormProps = {
  book: MyBookItem;
  /** 읽은 날 yyyy-MM-dd (오늘 이하) */
  date: string;
  today: string;
  onBack: () => void;
  /** 꽂은 뒤 (책장 새로고침까지 끝난 뒤) */
  onSaved: () => void;
};

/**
 * 책 한 권 꽂기 (#109): 쪽수·메모(선택) + 완독 체크 + 꽂기. 창 제목이 책 제목이다.
 * 저장은 기록 화면과 같은 useCreateLogs라 규칙·새로고침이 같다. 실패하면 이유를 보여 주고 입력은 그대로 둔다
 */
export function RecordForm({ book, date, today, onBack, onSaved }: RecordFormProps) {
  const [draft, setDraft] = useState<LogDraft>({ startPage: "", endPage: "", memo: "" });
  const [finished, setFinished] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const mutation = useCreateLogs();

  const save = () => {
    if (mutation.isPending) return;
    const checked = validateLogDraft(draft);
    if (!checked.ok) {
      setError(logDraftErrorMessage(checked.error));
      return;
    }
    setError(null);
    mutation.mutate([{ userBookId: book.userBookId, readDate: date, ...checked.content, finished }], {
      onSuccess: ([result]) => {
        if (result.ok) onSaved();
        else setError(logErrorMessage(result.error));
      },
      onError: (e) => setError(logErrorMessage(e)),
    });
  };

  return (
    <div className={styles.form}>
      <p className={styles.when}>{dayTitle(date)}에 꽂습니다</p>
      <LogFields
        draft={draft}
        onChange={(patch) => {
          setDraft((d) => ({ ...d, ...patch }));
          setError(null);
        }}
        hint="안 적어도 됩니다. 시작 쪽과 끝 쪽을 모두 적으면 읽은 만큼 책이 두꺼워집니다."
      />
      <label className={styles.finish}>
        <input
          type="checkbox"
          checked={finished}
          disabled={mutation.isPending}
          onChange={(e) => {
            setFinished(e.target.checked);
            setError(null);
          }}
        />
        <span>{finishLabel(date, today)}</span>
      </label>
      <div className={styles.footer}>
        {error && (
          <p className={styles.error} role="alert">
            {error}
          </p>
        )}
        <div className={styles.actions}>
          {/* 목록에서 누른 버튼이 사라지므로 포커스를 창 안에 둔다. 입력 칸에 두면 키패드가 바로 화면을 가린다 */}
          <button type="button" className={styles.back} autoFocus disabled={mutation.isPending} onClick={onBack}>
            뒤로
          </button>
          <button type="button" className={styles.primary} disabled={mutation.isPending} onClick={save}>
            {mutation.isPending ? "꽂는 중…" : "꽂기"}
          </button>
        </div>
      </div>
    </div>
  );
}
