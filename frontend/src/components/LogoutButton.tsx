import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { logout } from "../api/client";
import { runLogout } from "../api/logout";
import { meQueryOptions } from "../api/useMe";
import styles from "./LogoutButton.module.css";

/**
 * 로그아웃 버튼 (#87). 프로필의 계정 칸에 둔다 (#111, 전에는 책장·서재 머리글).
 * 로그인했을 때(GET /api/me 성공)만 보인다. 비로그인 화면에 로그아웃이 보이면 어색해서.
 */
export function LogoutButton() {
  const { isSuccess } = useQuery(meQueryOptions);
  const queryClient = useQueryClient();
  const [pending, setPending] = useState(false);

  if (!isSuccess) return null;

  const onClick = () => {
    setPending(true);
    runLogout({
      confirm: (message) => window.confirm(message),
      logout,
      clearCache: () => queryClient.clear(),
      // 페이지를 새로 연다 (#109): 화면에 남은 이전 사용자의 상태까지 모두 지우고 로그인 여부를 다시 확인해 시작 화면이 나온다
      navigate: (to) => window.location.replace(to),
      notify: (message) => window.alert(message),
    }).finally(() => setPending(false));
  };

  return (
    <button type="button" className={styles.button} disabled={pending} onClick={onClick}>
      로그아웃
    </button>
  );
}
