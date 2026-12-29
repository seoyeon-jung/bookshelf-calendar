import { useLayoutEffect } from "react";
import type { ShelfTheme } from "../shelf/theme";

/**
 * 고른 서재 디자인을 화면 전체에 적용한다 (#146): <html data-shelf="이름">이면 tokens.css의 그 색 묶음을 쓴다.
 * 컴포넌트는 색 변수만 보므로 디자인마다 따로 고치지 않아도 된다.
 * 화면을 그리기 전에 바꿔서(useLayoutEffect) 기본 디자인이 잠깐 보이지 않게 한다
 */
export function useShelfTheme(theme: ShelfTheme) {
  useLayoutEffect(() => {
    const root = document.documentElement;
    root.dataset.shelf = theme;
    // 휴대폰 브라우저의 위쪽 색도 바탕색과 맞춘다
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute("content", getComputedStyle(root).getPropertyValue("--color-bg").trim());
  }, [theme]);
}
