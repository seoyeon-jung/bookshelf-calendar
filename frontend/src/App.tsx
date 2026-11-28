import { Routes, Route, NavLink } from "react-router-dom";
import { Logo } from "./components/Logo";

const Page = ({ title }: { title: string }) => (
  <main style={{ flex: 1, padding: 20 }}>
    <h1 style={{ fontFamily: "var(--font-title)" }}>{title}</h1>
  </main>
);

export default function App() {
  return (
    <>
      <header style={{ padding: "20px 20px 4px" }}>
        <Logo />
      </header>
      <Routes>
        <Route path="/" element={<Page title="책장" />} />
        <Route path="/year" element={<Page title="나의 2026 책장" />} />
        <Route path="/add" element={<Page title="올해 읽은 책 꽂기" />} />
        <Route path="/library" element={<Page title="서재" />} />
      </Routes>
      <nav
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(3, 1fr)",
          borderTop: "1px solid var(--color-border)",
          background: "var(--color-surface)",
        }}
      >
        <NavLink to="/" end style={{ padding: 12, textAlign: "center" }}>
          책장
        </NavLink>
        <NavLink to="/year" style={{ padding: 12, textAlign: "center" }}>
          올해 책장
        </NavLink>
        <NavLink to="/library" style={{ padding: 12, textAlign: "center" }}>
          서재
        </NavLink>
      </nav>
    </>
  );
}
