import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { meQueryOptions } from "../../api/useMe";
import type { YearShelf } from "../../api/yearShelf";
import { canShareImage, downloadImage, shareImage } from "../../shelf/saveImage";
import { renderShareImage } from "../../shelf/shareImageDraw";
import type { ShareRatio } from "../../shelf/shareImageLayout";
import { todayKst } from "../../shelf/date";
import { isPastYear } from "../../shelf/year";
import styles from "./ShareImagePanel.module.css";

const RATIOS: { value: ShareRatio; label: string }[] = [
  { value: "9x16", label: "9:16 스토리" },
  { value: "1x1", label: "1:1 피드" },
];

/** 만든 이미지. 만들 때의 응답·비율과 지금이 다르면 다시 만들어야 한다 */
type Made = { file: File; url: string; data: YearShelf; ratio: ShareRatio };

/**
 * 공유 이미지 만들기·저장 (#54). 만들기 → 미리보기 → 저장·공유 2단계.
 * "이미지 저장"은 항상 PNG 다운로드, "공유하기"는 파일 공유를 지원할 때만 보인다 (#87).
 * 공유하기를 누르면 다른 작업을 기다리지 않고 바로 공유 시트를 연다 (iOS Safari의 사용자 제스처 제약).
 * 데이터는 이미 받은 연간 책장 응답과 닉네임(GET /api/me)만 쓰고, 이미지는 서버로 보내지 않는다.
 */
export function ShareImagePanel({ data }: { data: YearShelf }) {
  const queryClient = useQueryClient();
  const [ratio, setRatio] = useState<ShareRatio>("9x16");
  const [made, setMade] = useState<Made | null>(null);
  const [making, setMaking] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const urlRef = useRef<string | null>(null);
  const aliveRef = useRef(true);

  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
      if (urlRef.current) URL.revokeObjectURL(urlRef.current);
      urlRef.current = null;
    };
  }, []);

  // 응답이 새로 오거나 비율을 바꾸면 이전 미리보기는 쓰지 않는다
  const current = made && made.data === data && made.ratio === ratio ? made : null;

  const make = async () => {
    setMaking(true);
    setMessage(null);
    try {
      // 닉네임은 만들 때 확보한다 (캐시에 있으면 바로). 못 가져오면 "나의 2026 책장"으로 만든다
      const nickname = await queryClient.ensureQueryData(meQueryOptions).then(
        (me) => me.nickname,
        () => null,
      );
      const file = await renderShareImage({ ...data, pastYear: isPastYear(data.year, todayKst()) }, ratio, nickname);
      if (!aliveRef.current) return;
      if (urlRef.current) URL.revokeObjectURL(urlRef.current);
      const url = URL.createObjectURL(file);
      urlRef.current = url;
      setMade({ file, url, data, ratio });
    } catch {
      if (aliveRef.current) setMessage("이미지를 만들지 못했습니다. 다시 시도해 주세요.");
    } finally {
      if (aliveRef.current) setMaking(false);
    }
  };

  const save = (file: File) => {
    setMessage(null);
    try {
      downloadImage(file);
      setMessage("이미지를 저장했습니다.");
    } catch {
      setMessage("이미지를 저장하지 못했습니다. 다시 시도해 주세요.");
    }
  };

  const share = (file: File) => {
    setMessage(null);
    // 공유 시트를 닫은 것(cancelled)은 안내하지 않는다
    shareImage(file).catch(() => {
      if (aliveRef.current) setMessage("공유하지 못했습니다. 다시 시도해 주세요.");
    });
  };

  return (
    <section className={styles.panel} aria-label="공유 이미지">
      <div className={styles.ratios} role="group" aria-label="이미지 비율">
        {RATIOS.map((r) => (
          <button
            key={r.value}
            type="button"
            className={`${styles.ratio} ${ratio === r.value ? styles.ratioSelected : ""}`}
            aria-pressed={ratio === r.value}
            disabled={making}
            onClick={() => setRatio(r.value)}
          >
            {r.label}
          </button>
        ))}
      </div>

      {!current && (
        <button type="button" className={styles.action} disabled={making} onClick={make}>
          {making ? "만드는 중" : "이미지 만들기"}
        </button>
      )}

      <p className={styles.message} role="status">
        {making ? "이미지를 만드는 중입니다." : message}
      </p>

      {current && (
        <>
          <img className={styles.preview} src={current.url} alt={`나의 ${data.year} 책장 공유 이미지 미리보기`} />
          <div className={styles.actions}>
            <button type="button" className={styles.action} onClick={() => save(current.file)}>
              이미지 저장
            </button>
            {canShareImage(current.file) && (
              <button type="button" className={styles.action} onClick={() => share(current.file)}>
                공유하기
              </button>
            )}
          </div>
        </>
      )}
    </section>
  );
}
