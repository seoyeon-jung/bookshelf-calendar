import { useId, useState, type FormEvent } from "react";
import { nicknameErrorMessage } from "../../api/errorMessage";
import { useUpdateNickname } from "../../api/useUpdateNickname";
import { NICKNAME_MAX, nicknameError, nicknameLength } from "../../shelf/profile";
import styles from "./NicknameForm.module.css";

type NicknameFormProps = {
  current: string;
  /** 저장했거나 바뀐 것이 없을 때 */
  onDone: () => void;
};

/** 닉네임 바꾸기 시트 내용 (#111) */
export function NicknameForm({ current, onDone }: NicknameFormProps) {
  const [value, setValue] = useState(current);
  const [inputError, setInputError] = useState<string | null>(null);
  const mutation = useUpdateNickname();
  const errorId = useId();
  const error = inputError ?? (mutation.error ? nicknameErrorMessage(mutation.error) : null);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (mutation.isPending) return;
    const invalid = nicknameError(value);
    setInputError(invalid);
    if (invalid) return;
    const nickname = value.trim();
    if (nickname === current) {
      onDone();
      return;
    }
    mutation.mutate(nickname, { onSuccess: onDone });
  };

  return (
    <form className={styles.form} onSubmit={submit}>
      <label className={styles.field}>
        <span>
          닉네임 ({nicknameLength(value)}/{NICKNAME_MAX})
        </span>
        <input
          className={styles.input}
          value={value}
          autoComplete="nickname"
          enterKeyHint="done"
          aria-invalid={error !== null}
          aria-describedby={error !== null ? errorId : undefined}
          onChange={(e) => {
            setValue(e.target.value);
            setInputError(null);
            mutation.reset();
          }}
        />
      </label>
      <p className={styles.hint}>공유 이미지의 책장 이름에도 쓰입니다.</p>
      {error && (
        <p id={errorId} className={styles.error} role="alert">
          {error}
        </p>
      )}
      <button type="submit" className={styles.submit} disabled={mutation.isPending}>
        {mutation.isPending ? "바꾸는 중…" : "바꾸기"}
      </button>
    </form>
  );
}
