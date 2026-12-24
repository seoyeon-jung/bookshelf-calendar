import { useState } from "react";
import type { BookSearchAttribution } from "../../api/books";
import type { MyBookItem } from "../../api/myBooks";
import { Attribution } from "../Attribution";
import { BookStatusActions, StatusNotice, type StatusNoticeValue } from "../BookStatusActions";
import { MiniSpine } from "./Spine";
import styles from "./ReadingNowCard.module.css";

type ReadingNowCardProps = {
  /** READING 상태의 책 (서재 목록 응답의 items) */
  items: MyBookItem[];
  limit: number;
  /** userBookId → 책등 색 키 (첫 화면 카드·이번 달 선반과 같은 색, #75) */
  colorOf: (userBookId: number) => string;
  /** 출처 표기 (서재 목록 응답). 책이 있을 때만 목록 하단에 보여 준다 */
  attribution: BookSearchAttribution;
};

/**
 * "펼쳐둔 책 N/10권"을 누르면 열리는 바텀 시트(#61)의 내용: N권 / 10권, 책별 예스24 링크, 2회독 이상이면 배지,
 * 책별 상태 바꾸기(완독·잠시 멈춤, #93).
 * 제목("지금 펼쳐둔 책")은 시트 머리에 있다
 */
export function ReadingNowCard({ items, limit, colorOf, attribution }: ReadingNowCardProps) {
  // 상태를 바꾸면 그 책이 목록에서 빠지므로 결과 문구는 목록 밖(여기)에 둔다 (#93)
  const [notice, setNotice] = useState<StatusNoticeValue | null>(null);
  return (
    <div>
      <p className={styles.count}>
        {items.length}권 / {limit}권
      </p>
      <StatusNotice notice={notice} />
      {items.length === 0 ? (
        <p className={styles.empty}>지금 펼쳐둔 책이 없습니다.</p>
      ) : (
        <ul className={styles.list}>
          {items.map((item) => {
            const cycleNo = item.currentCycle?.cycleNo ?? 1;
            return (
              <li key={item.userBookId} className={styles.entry}>
                <div className={styles.item}>
                  <MiniSpine color={colorOf(item.userBookId)} reread={cycleNo >= 2} />
                  <span className={styles.bookTitle}>{item.bookInfo?.title ?? "책 정보 없음"}</span>
                  {cycleNo >= 2 && <span className={styles.badge}>{cycleNo}회독</span>}
                  {item.detailUrl && (
                    <a className={styles.link} href={item.detailUrl} target="_blank" rel="noopener noreferrer">
                      예스24에서 보기
                    </a>
                  )}
                </div>
                {/* 상태 바꾸기 (#93): 완독·잠시 멈춤. 바꾸면 이 목록에서 빠진다 */}
                <BookStatusActions
                  userBookId={item.userBookId}
                  status={item.status}
                  title={item.bookInfo?.title ?? null}
                  onChanged={setNotice}
                />
              </li>
            );
          })}
        </ul>
      )}
      {items.length > 0 && <Attribution attribution={attribution} />}
    </div>
  );
}
