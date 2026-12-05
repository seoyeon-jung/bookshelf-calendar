import styles from "./SpineImage.module.css";

type SpineImageProps = {
  url: string;
  /** contain: 잘리지 않게 (서재·연간, 폭을 이미지 비율로 정함), cover: 폭 안을 꽉 채워 가운데만 (월간, 폭 = 그날 쪽수) */
  fit: "contain" | "cover";
  /** 불러오는 중·판정 전에는 숨긴다 ("이미지 준비중" 대체 이미지가 잠깐 보이지 않게) */
  hidden: boolean;
  onLoad: (naturalWidth: number, naturalHeight: number) => void;
  onError: () => void;
};

/**
 * 예스24 책등 이미지 (#79, 서재·월간·연간 공용). 화면 표시만 하고 저장하지 않는다.
 * 책등 이름은 감싼 버튼·목록이 주므로 이미지는 장식(alt="")이다.
 */
export function SpineImage({ url, fit, hidden, onLoad, onError }: SpineImageProps) {
  return (
    <img
      className={`${styles.img} ${styles[fit]} ${hidden ? styles.hidden : ""}`}
      src={url}
      alt=""
      loading="lazy"
      onLoad={(e) => onLoad(e.currentTarget.naturalWidth, e.currentTarget.naturalHeight)}
      onError={onError}
    />
  );
}
