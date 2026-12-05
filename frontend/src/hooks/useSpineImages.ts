import { useCallback, useState } from "react";
import type { SpineImageState } from "../shelf/spineImage";

/**
 * 책등 이미지 URL별 불러오기 결과 (#79, 화면 메모리에만, 저장 없음).
 * 결과에 따라 책등 폭이 바뀌어 줄·선반 계산을 다시 해야 하는 화면(서재·연간 책장)이 위에서 들고 쓴다.
 */
export function useSpineImages() {
  const [states, setStates] = useState<ReadonlyMap<string, SpineImageState>>(() => new Map());

  const save = useCallback((url: string, state: SpineImageState) => {
    setStates((prev) => new Map(prev).set(url, state));
  }, []);

  return {
    stateOf: (url: string | null) => (url === null ? undefined : states.get(url)),
    onLoad: (url: string, naturalWidth: number, naturalHeight: number) =>
      save(url, { kind: "loaded", naturalWidth, naturalHeight }),
    onError: (url: string) => save(url, { kind: "failed" }),
  };
}
