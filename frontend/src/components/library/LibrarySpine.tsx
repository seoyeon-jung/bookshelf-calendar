import { spineColorVar } from "../../shelf/spineSize";
import type { SpineFace } from "../../shelf/library";
import styles from "./LibrarySpine.module.css";

type LibrarySpineProps = {
  /** 이미지 불러오기 결과까지 반영한 모양 (resolveFace) */
  face: SpineFace;
  /** 이미지 책등인데 아직 불러오는 중: 판형 폭으로 자리만 잡고 이미지는 숨긴다 ("이미지 준비중" 대체 이미지가 잠깐 보이지 않게) */
  loading: boolean;
  /** 스크린리더 이름 ("제목, 상태, N회독"). 이미지 위에 제목 글자를 겹치지 않으므로 제목은 여기로 준다 */
  label: string;
  selected: boolean;
  onOpen: () => void;
  onImageLoad: (naturalWidth: number, naturalHeight: number) => void;
  onImageError: () => void;
};

/**
 * 서재 선반에 꽂힌 책등 한 권 = 버튼 (#77). 누르면 그 책의 바텀 시트가 열린다.
 * 예스24 책등 이미지가 있으면 이미지(화면 표시만, 저장 없음)를 잘리지 않게(contain) 그리고, 폭은 실제 비율로 정한다(LibraryShelf).
 * 이미지가 없거나, 불러오기에 실패하거나, "이미지 준비중" 대체 이미지면 서버 색 + 세로 제목 + 띠·회독 표시(월간 책장 규칙).
 * 터치 영역: 폭 24px 이상 × 높이 170px 이상(실제 판형 비율). 프로젝트 44px 규칙의 예외로, WCAG 2.2 AA 2.5.8(최소 24px) 기준 (사용자 승인 12/5).
 */
export function LibrarySpine({ face, loading, label, selected, onOpen, onImageLoad, onImageError }: LibrarySpineProps) {
  const isImage = face.kind === "image" && face.url !== null;

  return (
    <button
      type="button"
      className={[
        styles.spine,
        isImage ? styles.image : styles.color,
        face.reread ? styles.reread : "",
        selected ? styles.selected : "",
      ].join(" ")}
      style={{
        width: face.width,
        height: face.height,
        // 이미지가 24px보다 좁아 남는 폭과, 불러오는 동안의 자리는 책 색으로 채운다
        backgroundColor: spineColorVar(face.colorKey),
      }}
      aria-label={label}
      aria-haspopup="dialog"
      onClick={onOpen}
    >
      {isImage ? (
        <img
          className={`${styles.img} ${loading ? styles.hidden : ""}`}
          src={face.url ?? undefined}
          alt=""
          loading="lazy"
          onLoad={(e) => onImageLoad(e.currentTarget.naturalWidth, e.currentTarget.naturalHeight)}
          onError={onImageError}
        />
      ) : (
        <span className={styles.title} aria-hidden="true">
          {face.title}
        </span>
      )}
    </button>
  );
}
