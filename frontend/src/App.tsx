import { Routes, Route, NavLink, useMatch } from "react-router-dom";
import { Logo } from "./components/Logo";
import { SearchPage } from "./pages/SearchPage";
import { LibraryPage } from "./pages/LibraryPage";
import { LogPage } from "./pages/LogPage";
import { ShelfPage } from "./pages/ShelfPage";
import { YearAddPage } from "./pages/YearAddPage";
import { YearShelfPage } from "./pages/YearShelfPage";
import { todayKst } from "./shelf/date";

// 하단 nav 링크: 터치 영역 44px 이상 (--tap-min)
const navLinkStyle = {
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  minHeight: "var(--tap-min)",
  padding: 12,
  textAlign: "center",
} as const;

// 연간 책장(/year) 머리글 오른쪽 배지 (#58). 연도는 화면과 같이 KST 올해
function YearBadge() {
  return (
    <span
      style={{
        padding: "3px 9px",
        fontSize: 11,
        fontWeight: 700,
        color: "var(--color-badge-ink)",
        background: "var(--color-accent-soft)",
        borderRadius: "var(--radius-pill)",
      }}
    >
      {todayKst().slice(0, 4)} 결산
    </span>
  );
}

export default function App() {
  // 빠른 등록(/year/add)은 페이지 안에 뒤로 가기 머리글이 있어 공통 로고 머리글을 숨긴다 (#60)
  const hideHeader = useMatch("/year/add") !== null;

  return (
    <>
      {!hideHeader && (
        <header
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            padding: "20px 20px 4px",
          }}
        >
          <Logo />
          <Routes>
            <Route path="/year" element={<YearBadge />} />
            <Route path="*" element={null} />
          </Routes>
        </header>
      )}
      <Routes>
        <Route path="/" element={<ShelfPage />} />
        <Route path="/year" element={<YearShelfPage />} />
        <Route path="/year/add" element={<YearAddPage />} />
        <Route path="/add" element={<LogPage />} />
        <Route path="/search" element={<SearchPage />} />
        <Route path="/library" element={<LibraryPage />} />
      </Routes>
      <nav
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(4, 1fr)",
          borderTop: "1px solid var(--color-border)",
          background: "var(--color-surface)",
        }}
      >
        <NavLink to="/" end style={navLinkStyle}>
          책장
        </NavLink>
        <NavLink to="/year" style={navLinkStyle}>
          올해 책장
        </NavLink>
        <NavLink to="/search" style={navLinkStyle}>
          검색
        </NavLink>
        <NavLink to="/library" style={navLinkStyle}>
          서재
        </NavLink>
      </nav>
    </>
  );
}
