import { useState } from "react";
import { errorMessage } from "../../api/errorMessage";
import { useUpdateShelfTheme } from "../../api/useUpdateAppearance";
import { cellDepth } from "../../shelf/bookCase";
import { SHELF_THEMES, type ShelfTheme } from "../../shelf/theme";
import { CaseCell } from "../CaseCell";
import { OldBook } from "../OldBook";
import { ShelfDecor } from "../ShelfDecor";
import styles from "./ShelfThemeForm.module.css";

type ShelfThemeFormProps = {
  current: ShelfTheme;
  /** 저장했거나 바뀐 것이 없을 때 */
  onDone: () => void;
};

/** 서재 디자인 고르기 시트 내용 (#146). 미리보기는 실제 책장 부품을 그 디자인의 색으로 그린 것이다 */
export function ShelfThemeForm({ current, onDone }: ShelfThemeFormProps) {
  const [picked, setPicked] = useState(current);
  const mutation = useUpdateShelfTheme();

  const save = () => {
    if (picked === current) onDone();
    else mutation.mutate(picked, { onSuccess: onDone });
  };

  return (
    <div className={styles.form}>
      <p className={styles.hint}>언제든 바꿀 수 있습니다. 기록은 그대로입니다.</p>
      <fieldset className={styles.themes} disabled={mutation.isPending}>
        <legend className={styles.srOnly}>서재 디자인</legend>
        {SHELF_THEMES.map(({ key, name, hint }) => (
          <label key={key} className={styles.theme}>
            <input
              type="radio"
              name="shelf-theme"
              className={styles.srOnly}
              checked={picked === key}
              onChange={() => {
                setPicked(key);
                mutation.reset();
              }}
            />
            <ThemePreview theme={key} />
            <span className={styles.name}>{name}</span>
            <span className={styles.about}>{key === current ? "사용 중" : hint}</span>
          </label>
        ))}
      </fieldset>
      {mutation.error && (
        <p className={styles.error} role="alert">
          {errorMessage(mutation.error)}
        </p>
      )}
      <button type="button" className={styles.submit} disabled={mutation.isPending} onClick={save}>
        {mutation.isPending ? "바꾸는 중…" : "이 디자인으로 바꾸기"}
      </button>
    </div>
  );
}

function ThemePreview({ theme }: { theme: ShelfTheme }) {
  return (
    <span className={styles.preview} data-shelf={theme} aria-hidden="true">
      <span className={styles.case}>
        <span className={styles.row}>
          <CaseCell depth={cellDepth(0.3, 0.2)} className={styles.cell}>
            <span className={styles.items}>
              <OldBook title="여름" color="spine-1" width={22} height={66} />
              <OldBook title="산책" color="spine-3" width={22} height={60} />
              <OldBook title="우주" color="spine-2" width={22} height={68} />
            </span>
          </CaseCell>
        </span>
        <span className={styles.row}>
          <CaseCell depth={cellDepth(0.2, 0.8)} className={styles.cell}>
            <span className={styles.items}>
              <ShelfDecor kind="tiger" height={54} />
            </span>
          </CaseCell>
          <CaseCell depth={cellDepth(0.8, 0.8)} className={styles.cell}>
            <span className={styles.items}>
              <OldBook title="네 시" color="spine-4" width={22} height={62} />
              <OldBook title="바다로" color="spine-5" width={22} height={67} />
            </span>
          </CaseCell>
        </span>
      </span>
    </span>
  );
}
