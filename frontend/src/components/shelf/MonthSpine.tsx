import type { useSpineImages } from "../../hooks/useSpineImages";
import { DAY_SPINE_HEIGHT, daySpine } from "../../shelf/dayBooks";
import { spineColorVar } from "../../shelf/spineSize";
import { ColorSpine } from "../ColorSpine";
import { SpineImage } from "../SpineImage";
import styles from "./MonthSpine.module.css";

type MonthSpineProps = {
  book: { spineUrl: string | null; title: string | null; color: string; cycleNo: number };
  /** 책등 이미지를 불러온 결과 (화면이 하나로 들고 있다) */
  images: ReturnType<typeof useSpineImages>;
};

/**
 * 월간 책장의 책 한 권 (#153): 하루 기록과 하루 기록 없이 완독한 책(#157)을 같은 크기로 그린다.
 * 책 이름은 감싼 버튼을 눌러 여는 목록이 알려 주므로 그림은 장식이다
 */
export function MonthSpine({ book: { spineUrl, title, color, cycleNo }, images }: MonthSpineProps) {
  const { kind, width, loading } = daySpine(spineUrl, images.stateOf(spineUrl));
  const reread = cycleNo >= 2;
  if (kind === "color" || spineUrl === null) {
    return <ColorSpine title={title} color={color} width={width} height={DAY_SPINE_HEIGHT} reread={reread} />;
  }
  return (
    <span
      className={`${styles.photo} ${reread ? styles.reread : ""}`}
      // 불러오는 동안의 자리는 책 색으로 채운다
      style={{ width, height: DAY_SPINE_HEIGHT, backgroundColor: spineColorVar(color) }}
    >
      <SpineImage
        url={spineUrl}
        fit="contain"
        hidden={loading}
        onLoad={(w, h) => images.onLoad(spineUrl, w, h)}
        onError={() => images.onError(spineUrl)}
      />
    </span>
  );
}
