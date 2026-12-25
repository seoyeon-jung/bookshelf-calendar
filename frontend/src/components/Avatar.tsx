import { avatarCrop, type DecorKind } from "../shelf/decor";
import { decorUrl } from "./decorImages";
import styles from "./Avatar.module.css";

type AvatarProps = {
  kind: DecorKind;
  /** 동그라미 지름(px) */
  size: number;
};

/** 프로필 사진: 캐릭터 얼굴을 동그랗게 자른다 (#141). 옆에 닉네임이 있어 스크린리더는 읽지 않는다 */
export function Avatar({ kind, size }: AvatarProps) {
  const crop = avatarCrop(kind, size);
  return (
    <span className={styles.avatar} style={{ width: size, height: size }}>
      <img src={decorUrl(kind)} width={crop.width} height={crop.height} style={{ left: crop.left, top: crop.top }} alt="" draggable={false} />
    </span>
  );
}
