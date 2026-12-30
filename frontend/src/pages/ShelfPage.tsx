import { useEffect, useMemo, useState } from "react";
import { useLocation, useSearchParams } from "react-router-dom";
import type { CalendarMonth, CalendarSpine } from "../api/calendar";
import { errorMessage, isUnauthorized, LOGIN_URL } from "../api/errorMessage";
import { useCalendarMonth } from "../api/useCalendarMonth";
import type { MyBookItem } from "../api/myBooks";
import { useMyBooks } from "../api/useMyBooks";
import { useElementWidth } from "../hooks/useElementWidth";
import { useSpineImages } from "../hooks/useSpineImages";
import { Attribution } from "../components/Attribution";
import { BottomSheet } from "../components/BottomSheet";
import { RecordForm } from "../components/log/RecordForm";
import { RecordPicker } from "../components/log/RecordPicker";
import { ReadingNowCard } from "../components/shelf/ReadingNowCard";
import { ReadingNowStrip } from "../components/shelf/ReadingNowStrip";
import { LogEditForm } from "../components/shelf/LogEditForm";
import { SelectedDayCard } from "../components/shelf/SelectedDayCard";
import { WeekShelf, type DayCell } from "../components/shelf/WeekShelf";
import { decorSpots } from "../shelf/bookCase";
import { DAY_NAMES, addMonths, formatMonthTitle, monthGrid, monthOf, todayKst } from "../shelf/date";
import { parseReadDateParam } from "../shelf/logForm";
import { miniSpineColor, monthSummary, summaryLine } from "../shelf/monthShelf";
import { readingStatusOf } from "../shelf/library";
import { scatterBooks } from "../shelf/scatter";
import { dayTitle } from "../shelf/sheet";
import styles from "./ShelfPage.module.css";

/** 같은 시점에 READING으로 둘 수 있는 최대 권수 (도메인 규칙) */
const READING_LIMIT = 10;

/** 너비를 재기 전 책장 안쪽 너비(px): 390px 화면 기준 */
const DEFAULT_SHELF_WIDTH = 360;

/** 처음 선택된 날: 이번 달이면 오늘, 지난 달이면 마지막 기록일, 기록이 없으면 1일 */
function defaultSelected(month: string, today: string, data: CalendarMonth | undefined): string {
  if (month === monthOf(today)) return today;
  const last = data?.days.at(-1);
  return last ? last.date : `${month}-01`;
}

/** 월간 책장: 한 주가 선반 한 줄 (#106). 기록은 캘린더 API, 지금 펼쳐둔 책은 서재 API(READING) */
export function ShelfPage() {
  // 오늘은 화면을 연 시점 기준 (KST)
  const [today] = useState(todayKst);
  const currentMonth = monthOf(today);
  // 하루 기록 화면에서 꽂고 돌아오면 ?date=기록한날로 온다. 그 날의 달을 열고 그 날을 선택한다 (첫 화면 상태로만 읽는다)
  const [searchParams, setSearchParams] = useSearchParams();
  const [initialDate] = useState(() => parseReadDateParam(searchParams.get("date"), today));
  const [month, setMonth] = useState(initialDate ? monthOf(initialDate) : currentMonth);
  // 사용자가 고른 날. 다른 달로 가면 무시하고 그 달의 기본값을 쓴다 (effect로 초기화하지 않기 위해)
  const [picked, setPicked] = useState<{ month: string; date: string } | null>(
    initialDate ? { month: monthOf(initialDate), date: initialDate } : null,
  );

  const { data, isPending, isError, error } = useCalendarMonth(month);
  // 실패하면 "펼쳐둔 책" 줄을 숨긴다 (비로그인·오류 안내는 위 요약 줄에서 한 번만)
  const readingNow = useMyBooks("READING");
  // 열린 바텀 시트 (#61): 날짜를 누르면 그날 기록, "펼쳐둔 책" 줄을 누르면 목록.
  // ?date=로 돌아올 때는 날짜 선택만 하고 시트는 열지 않는다
  const [sheet, setSheet] = useState<"day" | "reading" | null>(null);
  // 날짜 시트에서 고르는 기록 (#73). null이면 그날 목록, 값이 있으면 같은 시트 안에서 날짜·쪽수·메모 고치기
  const [editingLogId, setEditingLogId] = useState<number | null>(null);
  // 날짜 시트에서 새로 꽂을 책 (#109). 값이 있으면 같은 시트가 쪽수·메모 입력으로 바뀐다
  const [recordBook, setRecordBook] = useState<MyBookItem | null>(null);

  // + 버튼 팝업에서 꽂으면(App) 이 화면이 떠 있는 채로 주소만 바뀐다. 표시가 새로 오면 그 날을 다시 고른다 (렌더 중 상태 조정, effect 없이)
  const recordedAt = (useLocation().state as { recordedAt?: number } | null)?.recordedAt;
  const [appliedRecord, setAppliedRecord] = useState(recordedAt);
  if (recordedAt !== appliedRecord) {
    setAppliedRecord(recordedAt);
    const date = recordedAt === undefined ? null : parseReadDateParam(searchParams.get("date"), today);
    if (date) {
      setMonth(monthOf(date));
      setPicked({ month: monthOf(date), date });
    }
  }

  const spinesByDate = useMemo(
    () => new Map<string, CalendarSpine[]>(data?.days.map((d) => [d.date, d.spines]) ?? []),
    [data],
  );
  // 하루 기록 없이 완독한 책은 오늘까지의 날짜 칸에 흩어 꽂는다 (#157, 화면에서만)
  const finishedByDate = useMemo(() => {
    const dates = monthGrid(month).filter((c) => c.inMonth && c.date <= today).map((c) => c.date);
    const logged = new Map([...spinesByDate].map(([date, spines]) => [date, spines.length]));
    return scatterBooks(dates, logged, data?.finishedBooks ?? []);
  }, [month, today, spinesByDate, data]);
  const weeks = useMemo(() => {
    const grid = monthGrid(month).map(
      (c): DayCell => ({ ...c, spines: c.inMonth ? [...(spinesByDate.get(c.date) ?? []), ...(finishedByDate.get(c.date) ?? [])] : [] }),
    );
    // 이웃 달 날짜만 있는 마지막 줄은 뺀다
    return Array.from({ length: 6 }, (_, w) => grid.slice(w * 7, w * 7 + 7)).filter((week) => week.some((c) => c.inMonth));
  }, [month, spinesByDate, finishedByDate]);
  // 소품은 기록을 불러온 뒤에 놓는다 (불러오는 동안 빈 책장에 나왔다가 사라지지 않게)
  const decor = useMemo(() => (data ? decorSpots(weeks, month) : []), [data, weeks, month]);

  // 꽂을 권수를 날짜 칸에 맞추려고 책장 안쪽 너비를 잰다 (칸 사이 틀 6px을 뺀다)
  const [weeksRef, measured] = useElementWidth<HTMLDivElement>();
  const cellWidth = (measured || DEFAULT_SHELF_WIDTH) / 7 - 6;
  const images = useSpineImages();

  const selected = picked?.month === month ? picked.date : defaultSelected(month, today, data);
  // 하단 + 버튼(App)이 고른 날로 기록을 시작하도록 지난 날이면 주소의 ?date=에 남긴다 (#105). 오늘·미래면 지운다.
  // replace라 뒤로 가기 기록은 늘지 않는다
  const dateParam = selected < today ? selected : null;
  const currentParam = searchParams.get("date");
  useEffect(() => {
    if (dateParam !== currentParam) setSearchParams(dateParam ? { date: dateParam } : {}, { replace: true });
  }, [dateParam, currentParam, setSearchParams]);
  const daySpines = spinesByDate.get(selected) ?? [];
  const dayFinished = finishedByDate.get(selected) ?? [];
  // 고치던 기록이 목록에서 사라지면(지운 뒤 다시 불러옴) 그날 목록을 보여 준다
  const editingSpine = editingLogId === null ? undefined : daySpines.find((s) => s.logId === editingLogId);
  const closeSheet = () => {
    setSheet(null);
    setEditingLogId(null);
    setRecordBook(null);
  };
  const isCurrentMonth = month === currentMonth;

  // 다음 달 이후도 넘겨 볼 수 있다 (빈 선반, "아직 오지 않은 달입니다."). 기록은 미래 날짜가 금지라 없다
  // 요약 권수는 서로 다른 책(userBookId) 수. 같은 책의 1·2회독도 1권 (#75)
  const finishedCount = (data?.finishedBooks ?? []).length;
  const line = summaryLine(month, currentMonth, monthSummary(data?.days ?? []), finishedCount);
  // 작은 책등 색: 서재 응답의 서버 색(달력과 같은 규칙, #77). 응답에 없을 때만 이번 달 선반 색·기존 규칙 (#75)
  const colorOf = (userBookId: number) =>
    readingNow.data?.items.find((b) => b.userBookId === userBookId)?.color ??
    miniSpineColor(userBookId, data?.days ?? []);

  // 이 화면에 책이 하나라도 보이면 출처를 표시한다
  const attribution =
    (data && (data.days.length > 0 || finishedCount > 0) ? data.attribution : undefined) ??
    (readingNow.data?.items.length ? readingNow.data.attribution : undefined);

  const moveMonth = (n: number) => setMonth((m) => addMonths(m, n));

  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <div className={styles.monthNav}>
          <h1 className={styles.monthTitle}>{formatMonthTitle(month)}</h1>
          {/* 화살표보다 앞에 두어, 나타나도 화살표 자리가 움직이지 않는다 */}
          {!isCurrentMonth && (
            <button
              type="button"
              className={styles.todayButton}
              onClick={() => {
                setMonth(currentMonth);
                setPicked(null);
              }}
            >
              오늘
            </button>
          )}
          <button type="button" className={styles.navButton} aria-label="이전 달" onClick={() => moveMonth(-1)}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              <path d="M15 6l-6 6 6 6" />
            </svg>
          </button>
          <button
            type="button"
            className={styles.navButton}
            aria-label="다음 달"
            onClick={() => moveMonth(1)}
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              <path d="M9 6l6 6-6 6" />
            </svg>
          </button>
        </div>
        <p className={styles.summary}>
          {isError ? (
            isUnauthorized(error) ? (
              <>
                로그인하면 내 책장을 볼 수 있습니다. <a href={LOGIN_URL}>로그인하기</a>
              </>
            ) : (
              errorMessage(error)
            )
          ) : isPending ? (
            "책장을 불러오는 중입니다."
          ) : line.kind === "text" ? (
            line.text
          ) : (
            <>
              {line.label} <b>{line.days}</b> 동안 <b>{line.books}</b>을 펼쳤습니다
            </>
          )}
        </p>
      </header>

      <div className={styles.weekdays} aria-hidden="true">
        {DAY_NAMES.map((name, i) => (
          <span key={name} className={i === 0 ? styles.sunday : undefined}>
            {name}
          </span>
        ))}
      </div>

      <div ref={weeksRef} className={styles.weeks}>
        {weeks.map((cells, w) => (
          <WeekShelf
            key={cells[0].date}
            cells={cells}
            cellWidth={cellWidth}
            position={(w + 0.5) / weeks.length}
            decor={decor.filter((d) => d.week === w)}
            images={images}
            today={today}
            selected={selected}
            onSelect={(date) => {
              // 이웃 달 날짜를 누르면 그 달로 넘어가면서 그 날을 선택한다
              const target = monthOf(date);
              if (target !== month) setMonth(target);
              setPicked({ month: target, date });
              setEditingLogId(null);
              setRecordBook(null);
              setSheet("day");
            }}
          />
        ))}
      </div>

      {/* 책장이 첫 화면의 주인공이라 펼쳐둔 책은 책장 아래에 둔다 (사용자 피드백) */}
      {readingNow.data && (
        <ReadingNowStrip
          items={readingNow.data.items}
          limit={READING_LIMIT}
          colorOf={colorOf}
          onOpen={() => setSheet("reading")}
        />
      )}
      {/* 책장과 카드에 책 제목이 보이므로 화면 아래에 출처 한 줄 */}
      {attribution && <Attribution attribution={attribution} />}

      <BottomSheet
        open={sheet !== null}
        onClose={closeSheet}
        title={
          sheet === "reading"
            ? "지금 펼쳐둔 책"
            : recordBook
              ? (recordBook.bookInfo?.title ?? "읽은 책 꽂기")
              : dayTitle(selected)
        }
      >
        {sheet === "day" && editingSpine && (
          <LogEditForm
            key={editingSpine.logId}
            spine={editingSpine}
            date={selected}
            today={today}
            onSaved={(date) => {
              // 시트를 닫고, 날짜를 옮겼으면 옮긴 날이 있는 달을 보여 준다
              setMonth(monthOf(date));
              setPicked({ month: monthOf(date), date });
              closeSheet();
            }}
            onDone={() => setEditingLogId(null)}
            onBack={() => setEditingLogId(null)}
          />
        )}
        {sheet === "day" && !editingSpine && !recordBook && (
          <SelectedDayCard
            loading={isPending}
            future={selected > today}
            spines={daySpines}
            finished={dayFinished}
            attribution={data?.attribution}
            onEdit={(spine) => setEditingLogId(spine.logId)}
            onSaved={closeSheet}
            // 읽는 중인 회독의 기록에만 상태 버튼 (#93 A안). 잠시 멈춤·완독 책은 서재에서 바꾼다
            statusOf={(spine) => readingStatusOf(readingNow.data?.items ?? [], spine.userBookId, spine.cycleNo)}
          />
        )}
        {/* 고른 날로 바로 기록하기 (#106, #109). 기록을 불러왔고 미래가 아닐 때만. 이미 꽂은 책은 위 목록에 있어 뺀다 */}
        {sheet === "day" && !editingSpine && !recordBook && data && selected <= today && readingNow.data && (
          <>
            <h3 className={styles.moreHeading}>{daySpines.length > 0 ? "더 꽂기" : "읽은 책 꽂기"}</h3>
            <RecordPicker
              books={readingNow.data.items}
              spines={daySpines}
              hideLogged
              date={selected}
              today={today}
              onPick={setRecordBook}
            />
            {daySpines.length === 0 && dayFinished.length === 0 && readingNow.data.items.length > 0 && (
              <Attribution attribution={readingNow.data.attribution} />
            )}
          </>
        )}
        {sheet === "day" && recordBook && (
          <RecordForm book={recordBook} date={selected} today={today} onBack={() => setRecordBook(null)} onSaved={closeSheet} />
        )}
        {sheet === "reading" && readingNow.data && (
          <ReadingNowCard items={readingNow.data.items} limit={READING_LIMIT} colorOf={colorOf} attribution={readingNow.data.attribution} />
        )}
      </BottomSheet>
    </main>
  );
}
