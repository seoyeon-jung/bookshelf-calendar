import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { LOGIN_URL } from "../api/errorMessage";
import { todayKst } from "../shelf/date";
import { spineColorVar, spineInkVar } from "../shelf/spineSize";
import { LegalLinks } from "./LegalLinks";
import { Logo } from "./Logo";
import { ShelfDecor } from "./ShelfDecor";
import styles from "./StartScreen.module.css";

/** 장식용 책. 제목은 모두 지어낸 것이다 (예스24 도서 정보가 아니라 출처 표기가 필요 없다) */
type StartBook = { title: string; color: string; width: number; left?: number };

const TOP_BOOKS: StartBook[] = [
  { title: "작은 방의 우주", color: "spine-4", width: 78, left: 9 },
  { title: "오후 네 시의 서점", color: "spine-5", width: 96 },
  { title: "느린 산책자", color: "spine-2", width: 86, left: 5 },
];
const BOTTOM_BOOKS: StartBook[] = [
  { title: "여름의 문장들", color: "spine-1", width: 88, left: 3 },
  { title: "바다를 건너는 법", color: "spine-3", width: 98 },
];

/** 로그인 전 시작 화면 (#109). 로그인하지 않은 것이 확인됐을 때만 App이 보여 준다. 선반 그림은 장식이라 읽지 않는다 */
export function StartScreen() {
  const [params] = useSearchParams();
  const [year] = useState(() => todayKst().slice(0, 4));
  // 카카오 로그인에 실패하거나 취소하면 서버가 /?login=error로 돌려보낸다 (SecurityConfig.failureUrl)
  const loginFailed = params.get("login") === "error";

  return (
    <main className={styles.page}>
      <div className={styles.intro}>
        <Logo />
        <h1 className={styles.title}>
          읽은 날마다
          <br />
          책장이 채워집니다
        </h1>
        <p className={styles.lead}>
          올해 읽은 책 3권만 꽂아도
          <br />
          나의 {year} 책장이 완성됩니다.
        </p>
      </div>

      <div className={styles.shelves} aria-hidden="true">
        <div className={styles.shelf}>
          <ShelfDecor kind="plant" height={78} />
          <Books books={TOP_BOOKS} />
        </div>
        <div className={styles.shelf}>
          <div className={styles.withCat}>
            <ShelfDecor kind="cat" height={44} />
            <Books books={BOTTOM_BOOKS} />
          </div>
          <ShelfDecor kind="lamp" height={92} />
        </div>
      </div>

      <div className={styles.action}>
        {loginFailed && (
          <p className={styles.error} role="alert">
            로그인하지 못했습니다. 다시 시도해 주세요.
          </p>
        )}
        <a className={styles.kakao} href={LOGIN_URL}>
          <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <path d="M12 4C6.8 4 3 7.2 3 11.2c0 2.6 1.6 4.8 4.1 6.1l-.8 3.2 3.7-2.4c.6.1 1.3.1 2 .1 5.2 0 9-3.1 9-7S17.2 4 12 4z" />
          </svg>
          카카오로 시작하기
        </a>
        <p className={styles.age}>만 14세 이상만 가입할 수 있습니다.</p>
        <LegalLinks />
      </div>
    </main>
  );
}

function Books({ books }: { books: StartBook[] }) {
  return (
    <div className={styles.books}>
      {books.map((b) => (
        <span
          key={b.title}
          className={styles.book}
          style={{
            width: `${b.width}%`,
            marginLeft: b.left === undefined ? undefined : `${b.left}%`,
            color: spineInkVar(b.color),
            backgroundColor: spineColorVar(b.color),
          }}
        >
          {b.title}
        </span>
      ))}
    </div>
  );
}
