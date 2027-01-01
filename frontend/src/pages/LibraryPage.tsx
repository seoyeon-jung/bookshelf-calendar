import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useDeferredBookInfo } from "../api/useDeferredBookInfo";
import { useMyBooks } from "../api/useMyBooks";
import { errorMessage, isUnauthorized } from "../api/errorMessage";
import { Attribution } from "../components/Attribution";
import { BottomSheet } from "../components/BottomSheet";
import { LibraryBookSheet } from "../components/library/LibraryBookSheet";
import { LibraryShelf } from "../components/library/LibraryShelf";
import { LoginLink } from "../components/LoginLink";
import { ShelfCard } from "../components/library/ShelfCard";
import { WishFinder } from "../components/library/WishFinder";
import { fillListItem, pendingIds } from "../shelf/deferredInfo";
import { libraryBookTitle, libraryView, parseFolded, toggleFolded, type FoldedShelf } from "../shelf/library";
import styles from "./LibraryPage.module.css";

const UNFOLDED_ID = "library-unfolded";

/**
 * 내 서재 (/library, #77). "읽는 중"·"잠시 멈춤" 선반은 항상 보이고, "읽고 싶은 책"·"완독"은 작은 책장 칸을 누르면
 * 아래에 펼쳐진다 (#135, 한 번에 하나). 펼친 칸은 URL ?tab=에 둬서 새로고침·뒤로 가기에도 유지된다 (처음은 모두 닫힘).
 * 전체 목록을 한 번만 받아 화면에서 나눈다 (GET /api/me/books 그대로, 칸을 펼쳐도 다시 조회하지 않음).
 * 책등을 누르면 그 책의 바텀 시트(#61)가 열린다.
 */
export function LibraryPage() {
  // #98 점진 로딩: 목록은 캐시에 있는 도서 정보만 담아 바로 받고, 나머지(PENDING)는 10권씩 차례로 채운다
  const { data, error, isPending, isFetching } = useMyBooks(undefined, { deferInfo: true });
  const { fills, settled } = useDeferredBookInfo(data ? pendingIds(data.items) : []);
  const items = data?.items.map((item) => fillListItem(item, fills, settled));
  const [searchParams, setSearchParams] = useSearchParams();
  const open = parseFolded(searchParams.get("tab"));
  // 시트에 띄운 책. 목록을 다시 불러와도 최신 값을 쓰도록 id만 들고 있는다
  const [openId, setOpenId] = useState<number | null>(null);
  // "읽고 싶은 책 찾기" 시트 (#135)
  const [finding, setFinding] = useState(false);
  const openBook = items?.find((b) => b.userBookId === openId) ?? null;
  const unfoldedRef = useRef<HTMLDivElement>(null);
  /** 눌러서 펼친 칸. 새로고침으로 펼쳐진 채 열릴 때는 화면을 옮기지 않는다 */
  const [pressed, setPressed] = useState<FoldedShelf | null>(null);

  const pressCard = (key: FoldedShelf) => {
    const next = toggleFolded(open, key);
    setPressed(next);
    setSearchParams(next ? { tab: next } : {}, { replace: true });
  };

  // 펼친 선반이 하단 메뉴 아래에 숨어 있으면 보이는 곳까지만 옮긴다 (이미 보이면 그대로)
  useEffect(() => {
    if (open === null || open !== pressed) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    unfoldedRef.current?.scrollIntoView({ block: "nearest", behavior: reduced ? "auto" : "smooth" });
  }, [open, pressed]);

  return (
    <main className={styles.page}>
      <h1 className={styles.srOnly}>서재</h1>

      {error ? (
        <div className={styles.message} role="alert">
          {isUnauthorized(error) ? (
            <>
              <p>로그인하면 내 서재를 볼 수 있습니다.</p>
              <LoginLink className={styles.loginButton}>
                로그인하기
              </LoginLink>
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
        (() => {
          const view = libraryView(items ?? [], open);
          const selectedId = openBook?.userBookId ?? null;
          const openOf = (book: { userBookId: number }) => setOpenId(book.userBookId);

          return (
            <div aria-busy={isFetching}>
              {(items ?? []).length === 0 && <p className={styles.message}>아래 + 버튼을 눌러 읽고 있는 책을 꽂아 보세요.</p>}

              {view.always.map((shelf) => (
                <LibraryShelf key={shelf.status} shelf={shelf} selectedId={selectedId} onOpen={openOf} />
              ))}

              <div className={styles.cards}>
                {view.folded.map(({ key, shelf }) => (
                  <ShelfCard
                    key={key}
                    label={shelf.label}
                    colors={shelf.books.map((b) => b.color)}
                    open={key === open}
                    controls={UNFOLDED_ID}
                    onToggle={() => pressCard(key)}
                  />
                ))}
              </div>

              {view.opened && (
                <div ref={unfoldedRef} className={styles.unfolded}>
                  <LibraryShelf
                    key={view.opened.status}
                    shelf={view.opened}
                    selectedId={selectedId}
                    onOpen={openOf}
                    unfolded={{ id: UNFOLDED_ID }}
                  />
                  {/* 읽고 싶은 책은 여기서만 담는다 (#135). 기록 화면은 읽는 중, 빠른 등록은 완독으로 담는다 */}
                  {open === "wish" && (
                    <button type="button" className={styles.find} aria-haspopup="dialog" onClick={() => setFinding(true)}>
                      읽고 싶은 책 찾기
                    </button>
                  )}
                </div>
              )}

              {/* 목록 하단 출처 한 번 (YES24 약관 제6조 ③). 각 책의 상품 링크는 시트에 있다 */}
              {(items ?? []).length > 0 && <Attribution attribution={data.attribution} />}
            </div>
          );
        })()
      )}

      <BottomSheet open={openBook !== null} onClose={() => setOpenId(null)} title={openBook ? libraryBookTitle(openBook) : ""}>
        {openBook && <LibraryBookSheet book={openBook} onSaved={() => setOpenId(null)} onRemoved={() => setOpenId(null)} />}
      </BottomSheet>

      <BottomSheet open={finding} onClose={() => setFinding(false)} title="읽고 싶은 책 찾기">
        <WishFinder books={items ?? []} />
      </BottomSheet>
    </main>
  );
}
