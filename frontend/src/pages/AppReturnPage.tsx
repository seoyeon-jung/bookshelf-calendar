import { Link, useLocation } from "react-router-dom";
import { appReturnLink } from "../native/returnLink";
import styles from "./AppReturnPage.module.css";

/** 앱 로그인 뒤 돌아가는 페이지 (/app/login, #174). App Link가 열리면 보이지 않고, 안 열릴 때만 버튼으로 돌아간다 */
export function AppReturnPage() {
  const { search } = useLocation();
  const params = new URLSearchParams(search);

  return (
    <main className={styles.page}>
      <h1 className={styles.title}>{params.has("code") ? "로그인했습니다" : "로그인하지 못했습니다"}</h1>
      <p className={styles.text}>아래 버튼을 눌러 독서잉 앱으로 돌아가 주세요.</p>
      <a className={styles.button} href={appReturnLink(window.location, params)}>
        앱으로 돌아가기
      </a>
      <Link className={styles.web} to="/">
        웹에서 보기
      </Link>
    </main>
  );
}
