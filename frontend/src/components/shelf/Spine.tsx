import { useState } from "react";
import type { CalendarSpine } from "../../api/calendar";
import { imageStatus, type SpineImageState } from "../../shelf/spineImage";
import { spineColorVar, spineHeight, spineWidth } from "../../shelf/spineSize";
import { SpineImage } from "../SpineImage";
import styles from "./Spine.module.css";

/**
 * 선반에 꽂히는 책등. 두께는 flex-basis로 주고 flex-shrink로 줄어들게 해서,
 * 한 칸에 책이 많으면 두께 비율을 유지한 채 칸 너비에 맞춰 줄어든다 (최소 2px, CSS).
 * 예스24 책등 이미지가 있으면 그 두께(그날 읽은 쪽수) 안에 무늬처럼 꽉 채운다 (#79, cover·가운데).
 * 두께 규칙은 그대로라 이미지 때문에 폭이 바뀌지 않는다. 불러오는 동안·"이미지 준비중"·실패면 지금 색 책등(띠 포함).
 * 이미지 상태는 책등마다 따로 둔다 (같은 책 여러 날 = 같은 주소라 브라우저 캐시를 쓴다).
 */
export function Spine({ spine }: { spine: CalendarSpine }) {
  const [image, setImage] = useState<SpineImageState | undefined>(undefined);
  const status = imageStatus(image);
  const showImage = spine.spineUrl !== null && status !== "fallback";

  return (
    <span
      className={[
        styles.spine,
        showImage && status === "ok" ? styles.image : "",
        spine.cycleNo >= 2 ? styles.reread : "",
      ].join(" ")}
      style={{
        flexBasis: spineWidth(spine.pagesRead, spine.heightLevel),
        height: spineHeight(spine.heightLevel),
        backgroundColor: spineColorVar(spine.color),
      }}
    >
      {showImage && spine.spineUrl !== null && (
        <SpineImage
          url={spine.spineUrl}
          fit="cover"
          hidden={status === "loading"}
          onLoad={(naturalWidth, naturalHeight) => setImage({ kind: "loaded", naturalWidth, naturalHeight })}
          onError={() => setImage({ kind: "failed" })}
        />
      )}
    </span>
  );
}

/** 카드 목록 앞에 붙는 작은 책등 */
export function MiniSpine({ color, reread }: { color: string; reread: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={`${styles.mini} ${reread ? styles.reread : ""}`}
      style={{ backgroundColor: spineColorVar(color) }}
    />
  );
}
