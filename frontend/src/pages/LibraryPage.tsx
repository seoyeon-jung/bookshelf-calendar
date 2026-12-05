import { useState } from "react";
import { useMyBooks } from "../api/useMyBooks";
import { errorMessage, isUnauthorized, LOGIN_URL } from "../api/errorMessage";
import { Attribution } from "../components/Attribution";
import { BottomSheet } from "../components/BottomSheet";
import { LibraryBookSheet } from "../components/library/LibraryBookSheet";
import { LibraryShelf } from "../components/library/LibraryShelf";
import { groupShelves, libraryBookTitle } from "../shelf/library";
import styles from "./LibraryPage.module.css";

/**
 * 내 서재 (/library, #77). 상태별 선반 4개(읽는 중 · 잠시 멈춤 · 완독 · 읽고 싶은 책)에 책등으로 꽂는다.
 * 전체 목록을 한 번만 받아 화면에서 나눈다 (GET /api/me/books 그대로, YES24 조회 증가 없음).
 * 책등을 누르면 그 책의 바텀 시트(#61)가 열린다.
 */
export function LibraryPage() {
  const { data, error, isPending, isFetching } = useMyBooks();
  // 시트에 띄운 책. 목록을 다시 불러와도 최신 값을 쓰도록 id만 들고 있는다
  const [openId, setOpenId] = useState<number | null>(null);
  const openBook = data?.items.find((b) => b.userBookId === openId) ?? null;

  return (
    <main className={styles.page}>
      <h1 className={styles.heading}>서재</h1>

      {error ? (
        <div className={styles.message} role="alert">
          {isUnauthorized(error) ? (
            <>
              <p>로그인하면 내 서재를 볼 수 있습니다.</p>
              <a className={styles.loginButton} href={LOGIN_URL}>
                로그인하기
              </a>
            </>
          ) : (
            <p>{errorMessage(error)}</p>
          )}
        </div>
      ) : isPending ? (
        <p className={styles.message} aria-live="polite">
          불러오는 중…
        </p>
      ) : (
        <div aria-busy={isFetching}>
          {data.items.length === 0 && <p className={styles.message}>서재에 담은 책이 없습니다.</p>}
          {groupShelves(data.items).map((shelf) => (
            <LibraryShelf
              key={shelf.status}
              shelf={shelf}
              selectedId={openBook?.userBookId ?? null}
              onOpen={(book) => setOpenId(book.userBookId)}
            />
          ))}
          {/* 목록 하단 출처 한 번 (YES24 약관 제6조 ③). 각 책의 상품 링크는 시트에 있다 */}
          {data.items.length > 0 && <Attribution attribution={data.attribution} />}
        </div>
      )}

      <BottomSheet open={openBook !== null} onClose={() => setOpenId(null)} title={openBook ? libraryBookTitle(openBook) : ""}>
        {openBook && <LibraryBookSheet book={openBook} />}
      </BottomSheet>
    </main>
  );
}
