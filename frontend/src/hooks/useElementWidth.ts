import { useEffect, useRef, useState } from "react";

/**
 * 요소의 실제 안쪽 너비(px)를 ResizeObserver로 잰다. 화면 너비가 바뀌면 다시 잰다.
 * 아직 재지 못했거나 ResizeObserver가 없으면 null (호출한 쪽이 기본값을 쓴다).
 */
export function useElementWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState<number | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return [ref, width] as const;
}
