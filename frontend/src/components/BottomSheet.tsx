import { useEffect, useId, useRef, type ReactNode } from "react";
import { isBackdropTap, keyboardInset } from "../shelf/sheet";
import styles from "./BottomSheet.module.css";

type BottomSheetProps = {
  open: boolean;
  /** Esc·배경 탭·닫기 버튼으로 닫힐 때 호출. 부모는 열림 상태를 false로 바꾼다 */
  onClose: () => void;
  /** 시트 제목. 스크린리더가 시트 이름으로 읽는다 (aria-labelledby) */
  title: string;
  children: ReactNode;
};

/**
 * 공용 바텀 시트 (#61). 브라우저 기본 <dialog> + showModal()로 뒤 화면을 가리고(inert) 포커스를 시트 안에 가둔다.
 * dialog 자체를 화면 전체 배경 레이어로 쓰고 시트는 안쪽 div로 아래에 붙인다.
 * 그래서 배경 탭은 "누른 곳·뗀 곳이 모두 dialog"로 판정하고, ::backdrop에 CSS 변수를 쓰지 않아도 된다.
 * 뒤 화면 스크롤 잠금은 global.css의 html:has(dialog[open]).
 * 내용은 열려 있을 때만 그린다 (닫으면 공유 이미지 미리보기 등 상태가 정리된다).
 */
export function BottomSheet({ open, onClose, title, children }: BottomSheetProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  /** 연 버튼. 닫으면 여기로 포커스를 돌려준다 */
  const returnRef = useRef<HTMLElement | null>(null);
  /** 마지막 pointerdown 위치 (배경 탭 판정) */
  const downRef = useRef<EventTarget | null>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      const active = document.activeElement;
      returnRef.current = active instanceof HTMLElement ? active : null;
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  // 키패드가 올라오면 가린 만큼 시트를 올린다 (#109). 값은 CSS 변수로만 넘겨 다시 그리지 않는다
  useEffect(() => {
    const dialog = dialogRef.current;
    const view = window.visualViewport;
    if (!open || !dialog || !view) return;
    const update = () => dialog.style.setProperty("--keyboard-inset", `${keyboardInset(dialog.offsetHeight, view)}px`);
    update();
    view.addEventListener("resize", update);
    view.addEventListener("scroll", update);
    return () => {
      view.removeEventListener("resize", update);
      view.removeEventListener("scroll", update);
      dialog.style.removeProperty("--keyboard-inset");
    };
  }, [open]);

  // Esc·dialog.close() 모두 close 이벤트로 온다. 연 버튼이 화면에 그대로 있을 때만 포커스를 돌려준다
  const handleClose = () => {
    const target = returnRef.current;
    returnRef.current = null;
    if (target?.isConnected) target.focus();
    onClose();
  };

  return (
    <dialog
      ref={dialogRef}
      className={styles.dialog}
      aria-labelledby={titleId}
      onClose={handleClose}
      onPointerDown={(e) => {
        downRef.current = e.target;
      }}
      onClick={(e) => {
        const backdrop = isBackdropTap(downRef.current, e.target, e.currentTarget);
        downRef.current = null;
        if (backdrop) e.currentTarget.close();
      }}
    >
      <div className={styles.sheet}>
        <div className={styles.head}>
          <h2 id={titleId} className={styles.title}>
            {title}
          </h2>
          <button type="button" className={styles.close} aria-label="닫기" onClick={() => dialogRef.current?.close()}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </div>
        <div className={styles.body}>{open && children}</div>
      </div>
    </dialog>
  );
}
