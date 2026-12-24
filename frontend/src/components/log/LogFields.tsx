import { MEMO_MAX, type LogDraft } from "../../shelf/logForm";
import styles from "./LogFields.module.css";

type LogFieldsProps = {
  draft: LogDraft;
  onChange: (patch: Partial<LogDraft>) => void;
  /** 쪽수 아래 안내 */
  hint: string;
};

/** 쪽수·메모 입력 칸 (#109). 기록 팝업·기록 화면·기록 고치기가 함께 쓴다. 검사 규칙은 validateLogDraft */
export function LogFields({ draft, onChange, hint }: LogFieldsProps) {
  return (
    <>
      <div className={styles.pages}>
        <label className={styles.field}>
          <span className={styles.label}>시작 쪽</span>
          <input
            className={styles.input}
            inputMode="numeric"
            value={draft.startPage}
            onChange={(e) => onChange({ startPage: e.target.value })}
            autoComplete="off"
          />
        </label>
        <label className={styles.field}>
          <span className={styles.label}>끝 쪽</span>
          <input
            className={styles.input}
            inputMode="numeric"
            value={draft.endPage}
            onChange={(e) => onChange({ endPage: e.target.value })}
            autoComplete="off"
          />
        </label>
      </div>
      <p className={styles.hint}>{hint}</p>
      <label className={styles.field}>
        <span className={styles.label}>
          메모 ({draft.memo.length}/{MEMO_MAX})
        </span>
        <textarea
          className={styles.textarea}
          value={draft.memo}
          onChange={(e) => onChange({ memo: e.target.value })}
          rows={3}
        />
      </label>
    </>
  );
}
