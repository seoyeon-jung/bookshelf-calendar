import { errorMessage } from "../../api/errorMessage";
import { useUpdateAvatar } from "../../api/useUpdateAppearance";
import { todayKst } from "../../shelf/date";
import { AVATARS, monthAvatar, type AvatarKey } from "../../shelf/theme";
import { Avatar } from "../Avatar";
import styles from "./AvatarForm.module.css";

/** 캐릭터 바꾸기 시트 내용 (#146). 누르면 바로 저장하고, 여러 개를 눌러 볼 수 있게 시트는 닫지 않는다 */
export function AvatarForm({ current }: { current: AvatarKey | null }) {
  const mutation = useUpdateAvatar();
  // 저장하는 동안에는 누른 것을 고른 것으로 보여 준다. 실패하면 원래 것으로 돌아가고 이유를 알려 준다
  const selected = mutation.isPending ? mutation.variables : current;
  const monthly = selected === null;
  const pick = (avatar: AvatarKey | null) => {
    if (!mutation.isPending && avatar !== current) mutation.mutate(avatar);
  };

  return (
    <div className={styles.form}>
      <button
        type="button"
        role="switch"
        aria-checked={monthly}
        className={styles.monthly}
        // 끄면 지금 보이는 이번 달 동물로 고정한다
        onClick={() => pick(monthly ? monthAvatar(todayKst()) : null)}
      >
        <span>달마다 띠 동물로 바뀌게</span>
        <span className={styles.track} aria-hidden="true" />
      </button>
      {mutation.error && (
        <p className={styles.error} role="alert">
          {errorMessage(mutation.error)}
        </p>
      )}
      <ul className={styles.list} aria-label="캐릭터">
        {AVATARS.map(({ key, kind, name }) => (
          <li key={key}>
            <button type="button" className={styles.avatar} aria-pressed={selected === key} onClick={() => pick(key)}>
              <span className={styles.ring}>
                <Avatar kind={kind} size={60} />
              </span>
              {name}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
