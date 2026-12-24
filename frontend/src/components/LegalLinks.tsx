import { Link } from "react-router-dom";
import styles from "./LegalLinks.module.css";

/** 처리방침·약관·계정 삭제 안내 링크 (#126). 시작 화면, 프로필, 세 문서 화면의 맨 아래에 둔다 */
export function LegalLinks() {
  return (
    <nav className={styles.links} aria-label="약관과 정책">
      <Link to="/privacy">개인정보처리방침</Link>
      <Link to="/terms">이용약관</Link>
      <Link to="/delete-account">계정 삭제 안내</Link>
    </nav>
  );
}
