import { useEffect, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { CONTACT_EMAIL } from "../legal/contact";
import { LegalLinks } from "./LegalLinks";
import { Logo } from "./Logo";
import styles from "./LegalPage.module.css";

/** 처리방침·약관·계정 삭제 안내의 공통 틀 (#126). 로그인하지 않아도 열리므로 하단 탭 없이 로고로만 돌아간다 */
export function LegalPage({ title, children }: { title: string; children: ReactNode }) {
  // 프로필 아래쪽 링크로 들어와도 처음부터 읽게 한다
  // 중괄호가 필요하다: 새 Chrome의 scrollTo는 Promise를 돌려줘, 그대로 반환하면 React가 정리 함수로 알고 부르다 오류가 난다
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [title]);

  return (
    <main className={styles.page}>
      <Link to="/" className={styles.home} aria-label="독서잉으로 돌아가기">
        <Logo />
      </Link>
      <h1 className={styles.title}>{title}</h1>
      <div className={styles.content}>{children}</div>
      <LegalLinks />
    </main>
  );
}

/** 문의 이메일. 아직 정하지 않았으면 빈 링크 대신 준비 중이라고 알린다 */
export function ContactEmail() {
  if (!CONTACT_EMAIL) return <>준비 중입니다</>;
  return <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>;
}
