import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { meQueryOptions } from "../../api/useMe";
import type { YearShelf } from "../../api/yearShelf";
import { canShareImages, downloadImage, shareImages } from "../../shelf/saveImage";
import { renderShareImages } from "../../shelf/shareImageDraw";
import { todayKst } from "../../shelf/date";
import { isPastYear } from "../../shelf/year";
import styles from "./ShareImagePanel.module.css";

/** 만든 이미지 (장 순서). 만들 때의 응답과 지금이 다르면 다시 만들어야 한다 */
type Made = { images: { file: File; url: string }[]; data: YearShelf };

/**
 * 공유 이미지 만들기·저장 (#54). 만들기 → 미리보기 → 저장·공유 2단계.
 * 책이 많으면 여러 장이다 (#104): 미리보기를 옆으로 넘기고, 저장은 장마다, 공유는 한 번에 한다.
 * "이미지 저장"은 항상 PNG 다운로드, "공유하기"는 파일 공유를 지원할 때만 보인다 (#87).
 * 공유하기를 누르면 다른 작업을 기다리지 않고 바로 공유 시트를 연다 (iOS Safari의 사용자 제스처 제약).
 * 데이터는 이미 받은 연간 책장 응답과 닉네임(GET /api/me)만 쓰고, 이미지는 서버로 보내지 않는다.
 */
export function ShareImagePanel({ data }: { data: YearShelf }) {
  const queryClient = useQueryClient();
  const [made, setMade] = useState<Made | null>(null);
  const [making, setMaking] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const urlsRef = useRef<string[]>([]);
  const aliveRef = useRef(true);

  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
      urlsRef.current.forEach((url) => URL.revokeObjectURL(url));
      urlsRef.current = [];
    };
  }, []);

  // 응답이 새로 오면 이전 미리보기는 쓰지 않는다
  const current = made && made.data === data ? made : null;
  const files = current?.images.map((image) => image.file) ?? [];
  const many = files.length > 1;

  const make = async () => {
    setMaking(true);
    setMessage(null);
    try {
      // 닉네임은 만들 때 확보한다 (캐시에 있으면 바로). 못 가져오면 "나의 2026 책장"으로 만든다
      const nickname = await queryClient.ensureQueryData(meQueryOptions).then(
        (me) => me.nickname,
        () => null,
      );
      const files = await renderShareImages({ ...data, pastYear: isPastYear(data.year, todayKst()) }, nickname);
      if (!aliveRef.current) return;
      urlsRef.current.forEach((url) => URL.revokeObjectURL(url));
      const images = files.map((file) => ({ file, url: URL.createObjectURL(file) }));
      urlsRef.current = images.map((image) => image.url);
      setMade({ images, data });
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

  const share = (files: File[]) => {
    setMessage(null);
    // 공유 시트를 닫은 것(cancelled)은 안내하지 않는다
    shareImages(files).catch(() => {
      if (aliveRef.current) setMessage("공유하지 못했습니다. 다시 시도해 주세요.");
    });
  };

  return (
    <section className={styles.panel} aria-label="공유 이미지">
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
          {many && <p className={styles.hint}>책이 많아 {current.images.length}장으로 나눴습니다. 옆으로 넘겨 확인하세요.</p>}
          {/* 옆으로 넘기는 영역이라 키보드로도 넘길 수 있게 포커스를 받는다 */}
          <ul className={styles.pages} aria-label="공유 이미지 미리보기" tabIndex={many ? 0 : undefined}>
            {current.images.map(({ file, url }, i) => (
              <li key={url} className={styles.page}>
                <img
                  className={styles.preview}
                  src={url}
                  alt={`나의 ${data.year} 책장 공유 이미지 미리보기${many ? ` ${i + 1}/${current.images.length}` : ""}`}
                />
                <button type="button" className={styles.action} onClick={() => save(file)}>
                  {many ? `${i + 1}번째 장 저장` : "이미지 저장"}
                </button>
              </li>
            ))}
          </ul>
          {canShareImages(files) && (
            <button type="button" className={styles.action} onClick={() => share(files)}>
              {many ? `${files.length}장 한 번에 공유하기` : "공유하기"}
            </button>
          )}
        </>
      )}
    </section>
  );
}
