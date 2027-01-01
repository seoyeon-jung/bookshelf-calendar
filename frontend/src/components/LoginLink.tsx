import type { ReactNode } from "react";
import { LOGIN_URL } from "../api/errorMessage";
import { appConnection } from "../native/connection";

/** 카카오 로그인으로 가는 링크 (#174). 웹은 서버의 로그인 주소로 이동하고, 앱은 시스템 브라우저를 연다 */
export function LoginLink({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <a
      className={className}
      href={LOGIN_URL}
      onClick={(e) => {
        const app = appConnection();
        if (!app) return;
        e.preventDefault();
        app.login().catch(() => window.location.replace("/?login=error"));
      }}
    >
      {children}
    </a>
  );
}
