import { Routes, Route, Link, NavLink, Navigate, useLocation, useMatch, useSearchParams } from "react-router-dom";
import { Logo } from "./components/Logo";
import { LibraryPage } from "./pages/LibraryPage";
import { LogPage } from "./pages/LogPage";
import { ProfilePage } from "./pages/ProfilePage";
import { ShelfPage } from "./pages/ShelfPage";
import { YearAddPage } from "./pages/YearAddPage";
import { YearShelfPage } from "./pages/YearShelfPage";
import { todayKst } from "./shelf/date";
import { addLogPath } from "./shelf/logForm";
import { parseYearParam } from "./shelf/year";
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
const LibraryIcon = (
  <svg {...iconProps}>
    <path d="M5 4h4v16H5zM10 4h4v16h-4zM15 5l3.5-1 2.5 15-3.5 1z" />
  </svg>
);

const ProfileIcon = (
  <svg {...iconProps}>
    <path d="M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4.5 20.5c.8-3.6 3.7-5.5 7.5-5.5s6.7 1.9 7.5 5.5" />
  </svg>
);

// 연간 책장(/year) 머리글 오른쪽 배지 (#58). 연도는 화면과 같이 주소의 ?year=, 없으면 KST 올해 (#119)
function YearBadge() {
  const [params] = useSearchParams();
  return <span className={styles.yearBadge}>{parseYearParam(params.get("year"), todayKst())} 결산</span>;
}

export default function App() {
  // 빠른 등록(/year/add)은 페이지 안에 뒤로 가기 머리글이 있어 공통 로고 머리글을 숨긴다 (#60)
  const hideHeader = useMatch("/year/add") !== null;
  // + 버튼은 모든 화면에 떠 있다 (#105). 책장에서 고른 지난 날은 주소(?date=)로 받는다
  const { pathname, search } = useLocation();
  const addPath = addLogPath(pathname, new URLSearchParams(search).get("date"), todayKst());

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
        {/* 검색 탭은 하루 기록의 "다른 책 찾기"로 합쳤다 (#71). 예전 링크는 기록 화면으로 보내고 방문 기록에 남기지 않는다 */}
        <Route path="/search" element={<Navigate to="/add" replace />} />
        <Route path="/library" element={<LibraryPage />} />
        <Route path="/profile" element={<ProfilePage />} />
      </Routes>
      {/* 어느 화면에서나 기록을 시작하는 떠 있는 버튼 (#105). 기록 화면 자신에서는 필요 없어 숨긴다 */}
      {pathname !== "/add" && (
        <div className={styles.addArea}>
          <Link to={addPath} className={styles.add} aria-label="오늘 읽은 책 꽂기">
            <svg {...iconProps} strokeWidth={2.4} strokeLinecap="round">
              <path d="M12 5v14M5 12h14" />
            </svg>
          </Link>
        </div>
      )}
      <nav className={styles.tabBar}>
        <NavLink to="/" end className={styles.tab}>
          {ShelfIcon}
          책장
        </NavLink>
        <NavLink to="/year" className={styles.tab}>
          {YearShelfIcon}
          올해 책장
        </NavLink>
        <NavLink to="/library" className={styles.tab}>
          {LibraryIcon}
          서재
        </NavLink>
        <NavLink to="/profile" className={styles.tab}>
          {ProfileIcon}
          프로필
        </NavLink>
      </nav>
    </>
  );
}
