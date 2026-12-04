import type { ReactNode } from "react";
import { Routes, Route, NavLink, Link } from "react-router-dom";
import { Logo } from "./components/Logo";
import { SearchPage } from "./pages/SearchPage";
import { LibraryPage } from "./pages/LibraryPage";
import { LogPage } from "./pages/LogPage";
import { ShelfPage } from "./pages/ShelfPage";
import { YearAddPage } from "./pages/YearAddPage";

const Page = ({ title, children }: { title: string; children?: ReactNode }) => (
  <main style={{ flex: 1, padding: 20 }}>
    <h1 style={{ fontFamily: "var(--font-title)" }}>{title}</h1>
    {children}
  </main>
);

// 올해 책장(자리표시)에서 빠른 등록으로 가는 버튼. 터치 영역 44px 이상
const yearAddLinkStyle = {
  display: "inline-flex",
  alignItems: "center",
  minHeight: "var(--tap-min)",
  padding: "0 18px",
  color: "var(--color-bg)",
  background: "var(--color-ink)",
  borderRadius: "var(--radius-pill)",
  textDecoration: "none",
} as const;

// 하단 nav 링크: 터치 영역 44px 이상 (--tap-min)
const navLinkStyle = {
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  minHeight: "var(--tap-min)",
  padding: 12,
  textAlign: "center",
} as const;

export default function App() {
  return (
    <>
      <header style={{ padding: "20px 20px 4px" }}>
        <Logo />
      </header>
      <Routes>
        <Route path="/" element={<ShelfPage />} />
        <Route
          path="/year"
          element={
            <Page title="나의 2026 책장">
              <Link to="/year/add" style={yearAddLinkStyle}>
                올해 읽은 책 꽂기
              </Link>
            </Page>
          }
        />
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
