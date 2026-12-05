import { useState } from "react";
import { spineColorVar } from "../../shelf/spineSize";
import type { SpineFace } from "../../shelf/library";
import styles from "./LibrarySpine.module.css";

type LibrarySpineProps = {
  face: SpineFace;
  /** 스크린리더 이름 ("제목, 상태, N회독"). 이미지 위에 제목 글자를 겹치지 않으므로 제목은 여기로 준다 */
  label: string;
  selected: boolean;
  onOpen: () => void;
};

/**
 * 서재 선반에 꽂힌 책등 한 권 = 버튼 (#77). 누르면 그 책의 바텀 시트가 열린다.
 * 예스24 책등 이미지가 있으면 이미지(화면 표시만, 저장 없음), 없거나 불러오기에 실패하면
 * 서버가 정한 색 + 세로 제목 + 띠·회독 표시(월간 책장 규칙)로 그린다.
 * 터치 영역: 폭 24px 이상 × 높이 120px 이상. 프로젝트 44px 규칙의 예외로, WCAG 2.2 AA 2.5.8(최소 24px) 기준 (사용자 승인 12/5).
 */
export function LibrarySpine({ face, label, selected, onOpen }: LibrarySpineProps) {
  const [imageFailed, setImageFailed] = useState(false);
  const showImage = face.kind === "image" && face.url !== null && !imageFailed;

  return (
    <button
      type="button"
      className={[
        styles.spine,
        showImage ? styles.image : styles.color,
        face.reread ? styles.reread : "",
        selected ? styles.selected : "",
      ].join(" ")}
      style={{
        width: face.width,
        height: face.height,
        backgroundColor: showImage ? undefined : spineColorVar(face.colorKey),
      }}
      aria-label={label}
      aria-haspopup="dialog"
      onClick={onOpen}
    >
      {showImage ? (
        <img
          className={styles.img}
          src={face.url ?? undefined}
          alt=""
          loading="lazy"
          onError={() => setImageFailed(true)}
        />
      ) : (
        <span className={styles.title} aria-hidden="true">
          {face.title}
        </span>
      )}
    </button>
  );
}
