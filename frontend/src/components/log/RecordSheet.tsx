import { useState } from "react";
import { errorMessage, isUnauthorized } from "../../api/errorMessage";
import type { MyBookItem } from "../../api/myBooks";
import { useCalendarMonth } from "../../api/useCalendarMonth";
import { useMyBooks } from "../../api/useMyBooks";
import { monthOf, todayKst } from "../../shelf/date";
import { parseReadDateParam } from "../../shelf/logForm";
import { Attribution } from "../Attribution";
import { BottomSheet } from "../BottomSheet";
import { LoginLink } from "../LoginLink";
import { LogDateRow } from "./LogDateRow";
import { RecordForm } from "./RecordForm";
import { RecordPicker } from "./RecordPicker";
import styles from "./RecordSheet.module.css";

type RecordSheetProps = {
  /** 처음 고른 날 (책장에서 고른 지난 날). 없으면 오늘 */
  initialDate: string | null;
  onClose: () => void;
  /** 꽂은 뒤. 부모가 창을 닫고 그 날의 책장으로 보낸다 */
  onSaved: (date: string) => void;
};

/**
 * + 버튼으로 여는 기록 팝업 (#109): 읽은 날 → 지금 읽는 책 → 쪽수·메모 → 꽂기를 한 창에서 한다.
 * 열 때마다 새로 붙으므로 오늘(KST)과 입력이 매번 새로 시작한다.
 */
export function RecordSheet({ initialDate, onClose, onSaved }: RecordSheetProps) {
  const [today] = useState(todayKst);
  const [date, setDate] = useState(initialDate ?? today);
  const [book, setBook] = useState<MyBookItem | null>(null);
  // 날짜 칸을 지우면 빈 값이 온다
  const validDate = parseReadDateParam(date, today);
  const reading = useMyBooks("READING");
  // 그날 이미 꽂은 책 표시용. 아직 못 받았거나 실패해도 고를 수 있고, 겹치면 서버가 막고 이유를 알려 준다
  const calendar = useCalendarMonth(monthOf(validDate ?? today));
  const spines = calendar.data?.days.find((d) => d.date === validDate)?.spines ?? [];

  return (
    <BottomSheet
      open
      onClose={onClose}
      title={book ? (book.bookInfo?.title ?? "읽은 책 꽂기") : "어떤 책을 읽으셨나요?"}
    >
      {book && validDate ? (
        <RecordForm book={book} date={validDate} today={today} onBack={() => setBook(null)} onSaved={() => onSaved(validDate)} />
      ) : reading.error ? (
        <div className={styles.message} role="alert">
          {isUnauthorized(reading.error) ? (
            <>
              <p>로그인하면 기록할 수 있습니다.</p>
              <LoginLink className={styles.login}>
                로그인하기
              </LoginLink>
            </>
          ) : (
            <p>{errorMessage(reading.error)}</p>
          )}
        </div>
      ) : (
        <>
          <div className={styles.date}>
            <LogDateRow date={date} today={today} onChange={setDate} />
          </div>
          {!validDate ? (
            <p className={styles.message}>읽은 날을 오늘이나 그 이전 날짜로 골라 주세요.</p>
          ) : !reading.data ? (
            <p className={styles.message} aria-live="polite">
              읽는 책을 불러오는 중입니다.
            </p>
          ) : (
            <>
              <RecordPicker
                books={reading.data.items}
                spines={spines}
                date={validDate}
                today={today}
                onPick={setBook}
                onLeave={onClose}
              />
              {reading.data.items.length > 0 && <Attribution attribution={reading.data.attribution} />}
            </>
          )}
        </>
      )}
    </BottomSheet>
  );
}
