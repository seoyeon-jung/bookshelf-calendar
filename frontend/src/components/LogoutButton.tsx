import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { logout } from "../api/client";
import { runLogout } from "../api/logout";
import { meQueryOptions } from "../api/useMe";
import styles from "./LogoutButton.module.css";

/**
 * 머리글 오른쪽 로그아웃 버튼 (#87). 책장·서재 머리글에만 둔다 (App.tsx의 LOGOUT_PATHS).
 * 로그인했을 때(GET /api/me 성공)만 보인다. 비로그인 화면에 로그아웃이 보이면 어색해서.
 */
export function LogoutButton() {
  const { isSuccess } = useQuery(meQueryOptions);
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [pending, setPending] = useState(false);

  if (!isSuccess) return null;

  const onClick = () => {
    setPending(true);
    runLogout({
      confirm: (message) => window.confirm(message),
      logout,
      clearCache: () => queryClient.clear(),
      // 이미 책장(/)이어도 이동하면 화면이 다시 그려지며 비워진 쿼리를 다시 받아 "로그인하면…" 안내가 보인다
      navigate: (to) => navigate(to, { replace: true }),
      notify: (message) => window.alert(message),
    }).finally(() => setPending(false));
  };

  return (
    <button type="button" className={styles.button} disabled={pending} onClick={onClick}>
      로그아웃
    </button>
  );
}
