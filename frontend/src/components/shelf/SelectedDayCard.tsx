import { useState } from "react";
import type { BookSearchAttribution } from "../../api/books";
import type { CalendarSpine } from "../../api/calendar";
import type { UserBookStatus } from "../../api/myBooks";
import { Attribution } from "../Attribution";
import { BookCover } from "../BookCover";
import { BookStatusActions, StatusNotice, type StatusNoticeValue } from "../BookStatusActions";
import styles from "./SelectedDayCard.module.css";

type SelectedDayCardProps = {
  /** 그 달 기록을 불러오는 중 (이웃 달 날짜를 눌러 달이 바뀐 직후) */
  loading?: boolean;
  /** 오늘 이후 날짜 (미래 달로 넘겼을 때) */
  future?: boolean;
  spines: CalendarSpine[];
  /** 출처 표기 (캘린더 응답). 책이 있는 날에만 카드 하단에 보여 준다 */
  attribution?: BookSearchAttribution;
  /** 기록 하나를 누르면 쪽수·메모 고치기·지우기 (#73) */
  onEdit: (spine: CalendarSpine) => void;
  /**
   * 기록의 책이 지금 어떤 상태인지 (#93 A안). 값이 있으면 그 줄 아래에 상태 버튼을 붙이고, null이면 붙이지 않는다.
   * 달력 응답에는 책 상태가 없어서 화면이 "읽는 중" 목록과 맞춰 정한다
   */
  statusOf?: (spine: CalendarSpine) => UserBookStatus | null;
};

/**
 * 날짜를 누르면 열리는 바텀 시트(#61)의 내용: 그날 펼친 책 목록, 기록이 없으면 안내 문구.
 * 날짜 제목("12월 5일 (토)")은 시트 머리에 있다. 기록 줄은 버튼이고, 예스24 링크는 버튼 밖에 둔다 (버튼 안 링크 금지)
 */
export function SelectedDayCard({ loading = false, future = false, spines, attribution, onEdit, statusOf }: SelectedDayCardProps) {
  // 상태를 바꾸면 그 줄의 버튼이 사라지므로(읽는 중이 아니게 됨) 결과 문구는 목록 밖(여기)에 둔다 (#93)
  const [notice, setNotice] = useState<StatusNoticeValue | null>(null);
  if (loading) return <p className={styles.empty}>불러오는 중입니다.</p>;
  return (
    <div>
      <StatusNotice notice={notice} />
      {spines.length > 0 && (
        <p className={styles.count}>{spines.length}권을 펼쳤습니다. 누르면 쪽수·메모를 고칠 수 있습니다.</p>
      )}
      {spines.length === 0 ? (
        <p className={styles.empty}>{future ? "아직 오지 않은 날입니다." : "이날은 기록이 없습니다."}</p>
      ) : (
        <ul className={styles.list}>
          {spines.map((s) => {
            const status = statusOf?.(s) ?? null;
            return (
              <li key={s.logId} className={styles.entry}>
                <div className={styles.item}>
                  <button type="button" className={styles.edit} onClick={() => onEdit(s)}>
                    <BookCover coverUrl={s.coverUrl} color={s.color} />
                    <span className={styles.body}>
                      <span className={styles.bookTitle}>{s.title ?? "도서 정보를 불러오지 못했습니다"}</span>
                      {(s.pagesRead !== null || s.memo !== null) && (
                        <span className={styles.sub}>
                          {[s.pagesRead !== null ? `${s.pagesRead}쪽` : null, s.memo !== null ? "메모" : null]
                            .filter(Boolean)
                            .join(" · ")}
                        </span>
                      )}
                    </span>
                    {s.cycleNo >= 2 && <span className={styles.badge}>{s.cycleNo}회독</span>}
                  </button>
                  {s.detailUrl && (
                    <a className={styles.link} href={s.detailUrl} target="_blank" rel="noopener noreferrer">
                      예스24에서 보기
                    </a>
                  )}
                </div>
                {/* 상태 바꾸기 (#93). 기록 고치기 버튼과 따로 둔다 (버튼 안 버튼 금지) */}
                {status && (
                  <BookStatusActions userBookId={s.userBookId} status={status} title={s.title} onChanged={setNotice} />
                )}
              </li>
            );
          })}
        </ul>
      )}
      {spines.length > 0 && attribution && <Attribution attribution={attribution} />}
    </div>
  );
}
