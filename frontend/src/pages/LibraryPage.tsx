import { useRef, useState, type KeyboardEvent } from "react";
import { useSearchParams } from "react-router-dom";
import { useDeferredBookInfo } from "../api/useDeferredBookInfo";
import { useMyBooks } from "../api/useMyBooks";
import { errorMessage, isUnauthorized, LOGIN_URL } from "../api/errorMessage";
import { Attribution } from "../components/Attribution";
import { BottomSheet } from "../components/BottomSheet";
import { LibraryBookSheet } from "../components/library/LibraryBookSheet";
import { LibraryShelf } from "../components/library/LibraryShelf";
import { WishFinder } from "../components/library/WishFinder";
import { fillListItem, pendingIds } from "../shelf/deferredInfo";
import { libraryBookTitle, libraryView, nextTabIndex, parseTab, type LibraryTab } from "../shelf/library";
import styles from "./LibraryPage.module.css";

const PANEL_ID = "library-tabpanel";
const tabId = (tab: LibraryTab) => `library-tab-${tab}`;

/**
 * 내 서재 (/library, #77). 위에는 "읽는 중" 선반을 항상 두고, 아래는 탭 3개(잠시 멈춤 · 완독 · 읽고 싶은 책)로
 * 고른 상태의 선반 하나만 보여 준다. 고른 탭은 URL ?tab=에 둬서 새로고침·뒤로 가기에도 유지된다 (처음은 완독).
 * 전체 목록을 한 번만 받아 화면에서 나눈다 (GET /api/me/books 그대로, 탭을 바꿔도 다시 조회하지 않음).
 * 책등을 누르면 그 책의 바텀 시트(#61)가 열린다.
 */
export function LibraryPage() {
  // #98 점진 로딩: 목록은 캐시에 있는 도서 정보만 담아 바로 받고, 나머지(PENDING)는 10권씩 차례로 채운다
  const { data, error, isPending, isFetching } = useMyBooks(undefined, { deferInfo: true });
  const { fills, settled } = useDeferredBookInfo(data ? pendingIds(data.items) : []);
  const items = data?.items.map((item) => fillListItem(item, fills, settled));
  const [searchParams, setSearchParams] = useSearchParams();
  const tab = parseTab(searchParams.get("tab"));
  // 시트에 띄운 책. 목록을 다시 불러와도 최신 값을 쓰도록 id만 들고 있는다
  const [openId, setOpenId] = useState<number | null>(null);
  // "읽고 싶은 책 찾기" 시트 (#135)
  const [finding, setFinding] = useState(false);
  const openBook = items?.find((b) => b.userBookId === openId) ?? null;
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const selectTab = (next: LibraryTab) => setSearchParams({ tab: next }, { replace: true });

  return (
    <main className={styles.page}>
      <h1 className={styles.srOnly}>서재</h1>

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
        (() => {
          const view = libraryView(items ?? [], tab);
          const selectedId = openBook?.userBookId ?? null;
          const openOf = (book: { userBookId: number }) => setOpenId(book.userBookId);

          // WAI-ARIA tabs: 고른 탭만 Tab 키로 들어가고(roving tabindex), 탭 사이는 화살표·Home·End로 옮긴다
          const onTabKeyDown = (e: KeyboardEvent<HTMLButtonElement>, index: number) => {
            const next = nextTabIndex(index, e.key, view.tabs.length);
            if (next === null) return;
            e.preventDefault();
            selectTab(view.tabs[next].tab);
            tabRefs.current[next]?.focus();
          };

          return (
            <div aria-busy={isFetching}>
              {(items ?? []).length === 0 && <p className={styles.message}>서재에 담은 책이 없습니다.</p>}

              <LibraryShelf shelf={view.reading} selectedId={selectedId} onOpen={openOf} />

              <div role="tablist" aria-label="서재 상태" className={styles.tabs}>
                {view.tabs.map((t, i) => (
                  <button
                    key={t.tab}
                    ref={(el) => {
                      tabRefs.current[i] = el;
                    }}
                    type="button"
                    role="tab"
                    id={tabId(t.tab)}
                    aria-selected={t.selected}
                    aria-controls={PANEL_ID}
                    tabIndex={t.selected ? 0 : -1}
                    className={styles.tab}
                    onClick={() => selectTab(t.tab)}
                    onKeyDown={(e) => onTabKeyDown(e, i)}
                  >
                    {t.label}
                    <span className={styles.tabCount}>{t.count}</span>
                  </button>
                ))}
              </div>
              <LibraryShelf
                shelf={view.selected}
                selectedId={selectedId}
                onOpen={openOf}
                panel={{ id: PANEL_ID, labelledBy: tabId(tab) }}
              />

              {/* 읽고 싶은 책은 여기서만 담는다 (#135). 기록 화면은 읽는 중, 빠른 등록은 완독으로 담는다 */}
              {tab === "wish" && (
                <button type="button" className={styles.find} aria-haspopup="dialog" onClick={() => setFinding(true)}>
                  읽고 싶은 책 찾기
                </button>
              )}

              {/* 목록 하단 출처 한 번 (YES24 약관 제6조 ③). 각 책의 상품 링크는 시트에 있다 */}
              {(items ?? []).length > 0 && <Attribution attribution={data.attribution} />}
            </div>
          );
        })()
      )}

      <BottomSheet open={openBook !== null} onClose={() => setOpenId(null)} title={openBook ? libraryBookTitle(openBook) : ""}>
        {openBook && <LibraryBookSheet book={openBook} onRemoved={() => setOpenId(null)} />}
      </BottomSheet>

      <BottomSheet open={finding} onClose={() => setFinding(false)} title="읽고 싶은 책 찾기">
        <WishFinder books={items ?? []} />
      </BottomSheet>
    </main>
  );
}
