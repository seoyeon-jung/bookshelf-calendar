import { Routes, Route, NavLink, useMatch } from "react-router-dom";
import { Logo } from "./components/Logo";
import { SearchPage } from "./pages/SearchPage";
import { LibraryPage } from "./pages/LibraryPage";
import { LogPage } from "./pages/LogPage";
import { ShelfPage } from "./pages/ShelfPage";
import { YearAddPage } from "./pages/YearAddPage";
import { YearShelfPage } from "./pages/YearShelfPage";
import { todayKst } from "./shelf/date";
import styles from "./App.module.css";

// 하단 탭 아이콘 (#62). 시안과 같은 24 viewBox 선 아이콘, 색은 currentColor로 탭 글자색을 따른다
const iconProps = {
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.8,
  "aria-hidden": true,
} as const;

const ShelfIcon = (
  <svg {...iconProps}>
    <path d="M3 20h18M5 20V8M9 20V5M13 20V9M17 20l-2-12 3-1 3 13" />
  </svg>
);
const YearShelfIcon = (
  <svg {...iconProps}>
    <path d="M4 4h16v16H4zM4 9h16M4 14h16" />
  </svg>
);
// 검색은 시안에 없어 같은 선 스타일의 돋보기로 그린다
const SearchIcon = (
  <svg {...iconProps}>
    <circle cx="11" cy="11" r="7" />
    <path d="M20 20l-4.5-4.5" />
  </svg>
);
const LibraryIcon = (
  <svg {...iconProps}>
    <path d="M5 4h4v16H5zM10 4h4v16h-4zM15 5l3.5-1 2.5 15-3.5 1z" />
  </svg>
);

// 연간 책장(/year) 머리글 오른쪽 배지 (#58). 연도는 화면과 같이 KST 올해
function YearBadge() {
  return <span className={styles.yearBadge}>{todayKst().slice(0, 4)} 결산</span>;
}

export default function App() {
  // 빠른 등록(/year/add)은 페이지 안에 뒤로 가기 머리글이 있어 공통 로고 머리글을 숨긴다 (#60)
  const hideHeader = useMatch("/year/add") !== null;

  return (
    <>
      {!hideHeader && (
        <header className={styles.header}>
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
      <nav className={styles.tabBar}>
        <NavLink to="/" end className={styles.tab}>
          {ShelfIcon}
          책장
        </NavLink>
        <NavLink to="/year" className={styles.tab}>
          {YearShelfIcon}
          올해 책장
        </NavLink>
        <NavLink to="/search" className={styles.tab}>
          {SearchIcon}
          검색
        </NavLink>
        <NavLink to="/library" className={styles.tab}>
          {LibraryIcon}
          서재
        </NavLink>
      </nav>
    </>
  );
}
