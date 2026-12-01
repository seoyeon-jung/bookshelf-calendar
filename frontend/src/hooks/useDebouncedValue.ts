import { useEffect, useState } from "react";

/**
 * 값이 delayMs 동안 바뀌지 않으면 그때 값을 돌려준다 (디바운스).
 * 검색창에서 타이핑할 때마다 API를 부르지 않고, 입력이 멈춘 뒤 한 번만 부르게 하려고 쓴다.
 * 300ms: 보통 타이핑 간격보다 길고, 사람이 기다린다고 느끼는 시간보다 짧다.
 */
export function useDebouncedValue<T>(value: T, delayMs = 300): T {
  const [debounced, setDebounced] = useState(value);

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delayMs);
    // 값이 다시 바뀌면 이전 타이머를 취소한다
    return () => clearTimeout(timer);
  }, [value, delayMs]);

  return debounced;
}
