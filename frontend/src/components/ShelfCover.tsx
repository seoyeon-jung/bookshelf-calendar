import { useState, type SyntheticEvent } from "react";
import { coverHeight, isPlaceholderCover, maybePlaceholderCover } from "../shelf/coverImage";
import { spineColorVar, spineInkVar } from "../shelf/spineSize";
import styles from "./ShelfCover.module.css";

type ShelfCoverProps = {
  /** 예스24 표지 주소. 없으면 null */
  coverUrl: string | null;
  /** 도서 정보 조회에 실패하면 null (색 책만 그린다) */
  title: string | null;
  /** 책 색 토큰 키 ("spine-3") */
  color: string;
  /** 표지 폭(px). 높이는 표지 비율로 정한다 */
  width: number;
  /** 2회독 이상: 표지 위에 금색 띠 */
  reread?: boolean;
  /** 전날에 이어 읽은 책의 표시. next는 다음 날에도 읽어서 띠가 오른쪽 끝까지 이어지는 모양 */
  continued?: "last" | "next";
};

/** cors: 픽셀을 읽을 수 있게 요청, plain: 그렇게 못 받으면 보통 이미지로 다시, failed: 색 책 */
type Step = "cors" | "plain" | "failed";

/**
 * 책장에 꽂은 앞표지 (#153). 모두 같은 크기이고, 표지는 잘리거나 늘어나지 않게 비율을 지켜 넣는다.
 * 불러오는 중·없음·실패·'이미지 준비중'이면 같은 크기의 색 책에 제목을 쓴다. 화면 표시만 하고 저장하지 않는다.
 * 책 이름은 감싼 버튼과 목록 시트가 알려 주므로 이미지는 장식(alt="")이다.
 */
export function ShelfCover({ coverUrl, title, color, width, reread = false, continued }: ShelfCoverProps) {
  return (
    <span
      className={`${styles.book} ${reread ? styles.reread : ""}`}
      style={{ width, height: coverHeight(width), color: spineInkVar(color), backgroundColor: spineColorVar(color) }}
    >
      {/* 주소가 바뀌면(책 정보를 나중에 채움) 불러오기 상태도 새로 시작한다 */}
      <Face key={coverUrl} coverUrl={coverUrl} title={title} small={width < 56} />
      {continued && <span className={`${styles.continued} ${continued === "next" ? styles.next : ""}`}>이어</span>}
    </span>
  );
}

function Face({ coverUrl, title, small }: { coverUrl: string | null; title: string | null; small: boolean }) {
  const [step, setStep] = useState<Step>("cors");
  const [ready, setReady] = useState(false);

  const onLoad = (e: SyntheticEvent<HTMLImageElement>) => {
    if (step === "cors" && looksPlaceholder(e.currentTarget)) setStep("failed");
    else setReady(true);
  };

  return (
    <>
      {!ready && title !== null && <span className={`${styles.title} ${small ? styles.small : ""}`}>{title}</span>}
      {coverUrl !== null && step !== "failed" && (
        <img
          key={step}
          className={`${styles.img} ${ready ? "" : styles.hidden}`}
          src={coverUrl}
          alt=""
          loading="lazy"
          crossOrigin={step === "cors" ? "anonymous" : undefined}
          onLoad={onLoad}
          onError={() => setStep(step === "cors" ? "plain" : "failed")}
        />
      )}
    </>
  );
}

/** 예스24는 표지가 없을 때 오류 대신 '이미지 준비중' 그림을 준다. 판정하지 못하면 받은 그림을 그대로 보여 준다 */
function looksPlaceholder(img: HTMLImageElement): boolean {
  if (!maybePlaceholderCover(img.naturalWidth, img.naturalHeight)) return false;
  const canvas = document.createElement("canvas");
  // 색만 보면 되므로 작게 줄여 읽는다
  canvas.width = 70;
  canvas.height = 100;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return false;
  try {
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return isPlaceholderCover(ctx.getImageData(0, 0, canvas.width, canvas.height).data);
  } catch {
    return false;
  }
}
