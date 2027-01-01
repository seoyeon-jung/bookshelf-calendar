import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Routes, Route, Link, NavLink, Navigate, matchPath, useLocation, useMatch, useNavigate } from "react-router-dom";
import { isUnauthorized } from "./api/errorMessage";
import { meQueryOptions } from "./api/useMe";
import { Avatar } from "./components/Avatar";
import { Logo } from "./components/Logo";
import { RecordSheet } from "./components/log/RecordSheet";
import { StartScreen } from "./components/StartScreen";
import { useShelfTheme } from "./hooks/useShelfTheme";
import { AppReturnPage } from "./pages/AppReturnPage";
import { DeleteAccountPage } from "./pages/DeleteAccountPage";
import { LibraryPage } from "./pages/LibraryPage";
import { LogPage } from "./pages/LogPage";
import { PrivacyPage } from "./pages/PrivacyPage";
import { ProfilePage } from "./pages/ProfilePage";
import { ShelfPage } from "./pages/ShelfPage";
import { TermsPage } from "./pages/TermsPage";
import { YearAddPage } from "./pages/YearAddPage";
import { YearShelfPage } from "./pages/YearShelfPage";
import { RETURN_PATH } from "./native/appLogin";
import { todayKst } from "./shelf/date";
import { parseReadDateParam } from "./shelf/logForm";
import { avatarKind, DEFAULT_SHELF_THEME } from "./shelf/theme";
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

/** 처리방침·약관·계정 삭제 안내 (#126). 로그인 전에는 단독으로, 로그인한 뒤에는 Shell 안에서 연다 */
const LEGAL_PATHS = ["/privacy", "/terms", "/delete-account"];
const legalRoutes = (
  <>
    <Route path="/privacy" element={<PrivacyPage />} />
    <Route path="/terms" element={<TermsPage />} />
    <Route path="/delete-account" element={<DeleteAccountPage />} />
  </>
);

/**
 * 로그인하지 않았으면 어느 주소든 시작 화면을 보여 준다 (#109).
 * 확인하는 동안에는 아무것도 그리지 않는다: 로그인한 사람에게 시작 화면이, 처음 온 사람에게 빈 책장이 깜빡이지 않게.
 * 401만 "로그인 안 함"이다. 서버 오류까지 시작 화면으로 보내면 기록이 사라진 것처럼 보여서, 그때는 각 화면이 오류를 안내한다
 */
export default function App() {
  const me = useQuery(meQueryOptions);
  const { pathname } = useLocation();
  const signedOut = isUnauthorized(me.error);
  useShelfTheme((!signedOut && me.data?.shelfTheme) || DEFAULT_SHELF_THEME);

  // 앱 로그인 뒤 브라우저에 잠깐 보이는 페이지 (#174). 브라우저의 웹 로그인 여부와 관계없다
  if (matchPath(RETURN_PATH, pathname)) return <AppReturnPage />;
  // 문서 화면은 로그인하지 않아도, 확인하는 중이거나 서버가 멈춰도 읽을 수 있어야 한다. 하단 탭은 로그인한 사람에게만 뜻이 있다
  if (LEGAL_PATHS.some((path) => matchPath(path, pathname)) && (signedOut || !me.data)) {
    return (
      <>
        <header className={styles.header}>
          <HomeLogo />
        </header>
        <Routes>{legalRoutes}</Routes>
      </>
    );
  }
  if (me.isPending) return null;
  if (signedOut) return <StartScreen />;
  return <Shell />;
}

/** 머리글 로고. 누르면 책장(로그인 전이면 시작 화면)으로 */
function HomeLogo() {
  return (
    <Link to="/" className={styles.home} aria-label="독서잉, 첫 화면으로 가기">
      <Logo />
    </Link>
  );
}

/** 로그인한 사용자의 화면 틀: 머리글, 페이지, + 버튼, 하단 탭 */
function Shell() {
  // 머리글 닉네임. App이 이미 불러온 값이라 새로 요청하지 않고, 닉네임을 바꾸면 함께 바뀐다
  const me = useQuery(meQueryOptions);
  // 빠른 등록(/year/add)은 페이지 안에 뒤로 가기 머리글이 있어 공통 로고 머리글을 숨긴다 (#60)
  const hideHeader = useMatch("/year/add") !== null;
  // + 버튼은 모든 화면에 떠 있다 (#105). 누르면 기록 팝업을 연다 (#109). 책장에서 고른 지난 날은 주소(?date=)로 받는다
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  const [recordOpen, setRecordOpen] = useState(false);
  const pickedDate = pathname === "/" ? parseReadDateParam(new URLSearchParams(search).get("date"), todayKst()) : null;
  const handleSaved = (date: string) => {
    setRecordOpen(false);
    // 꽂은 날의 책장으로. 이미 책장이면 뒤로 가기가 늘지 않게 바꾸기만 한다. state는 책장에게 그 날을 다시 고르라는 표시
    navigate(`/?date=${date}`, { replace: pathname === "/", state: { recordedAt: Date.now() } });
  };

  return (
    <>
      {!hideHeader && (
        <header className={styles.header}>
          <HomeLogo />
          {me.data && (
            <Link to="/profile" className={styles.nickname} aria-label={`${me.data.nickname}, 프로필로 가기`}>
              <span className={styles.nicknameText}>{me.data.nickname}</span>
              {/* 프로필 사진: 고른 캐릭터, 없으면 이번 달의 띠 동물 (#146) */}
              <Avatar kind={avatarKind(me.data.avatar, todayKst())} size={34} />
            </Link>
          )}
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
        {legalRoutes}
      </Routes>
      {/* 어느 화면에서나 기록을 시작하는 떠 있는 버튼 (#105). 기록 화면 자신에서는 필요 없어 숨긴다 */}
      {pathname !== "/add" && (
        <div className={styles.addArea}>
          <button type="button" className={styles.add} aria-haspopup="dialog" aria-label="읽은 책 꽂기" onClick={() => setRecordOpen(true)}>
            <svg {...iconProps} strokeWidth={2.4} strokeLinecap="round">
              <path d="M12 5v14M5 12h14" />
            </svg>
          </button>
        </div>
      )}
      {recordOpen && (
        <RecordSheet initialDate={pickedDate} onClose={() => setRecordOpen(false)} onSaved={handleSaved} />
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
