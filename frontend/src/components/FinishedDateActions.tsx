import { useId, useState } from "react";
import { finishedEditErrorMessage } from "../api/errorMessage";
import { useAddFinishedLog, useChangeFinished } from "../api/useEditLog";
import { formatMonthDay, todayKst } from "../shelf/date";
import {
  draftFromFinished,
  finishedChangedText,
  finishedMonths,
  finishedValue,
  finishedYears,
  latestReadDate,
  type FinishedDraft,
} from "../shelf/finishedEdit";
import type { StatusNoticeValue } from "./BookStatusActions";
import styles from "./FinishedDateActions.module.css";

type FinishedDateActionsProps = {
  userBookId: number;
  /** 고칠 회독 (다시 읽은 책은 회독마다 완독한 날이 있다) */
  cycleNo: number;
  finishedAt: string;
  finishedPrecision: "DAY" | "MONTH" | "YEAR";
  /** 스크린리더용 책 제목. 없으면 "이 책" */
  title: string | null;
  /** 결과 문구. 고치면 책이 다른 날·달로 옮겨져 이 컴포넌트가 사라질 수 있어 부모가 보여 준다 */
  onChanged: (notice: StatusNoticeValue) => void;
};

const PRECISIONS = [
  ["DAY", "날짜"],
  ["MONTH", "달만"],
  ["YEAR", "기억 안 나요"],
] as const;

/** 완독한 책의 날짜 고치기 (#159): 완독한 날 고치기, 읽은 날 추가. 책장·올해 책장·서재 시트가 함께 쓴다 */
export function FinishedDateActions({ userBookId, cycleNo, finishedAt, finishedPrecision, title, onChanged }: FinishedDateActionsProps) {
  const [open, setOpen] = useState<"finished" | "read" | null>(null);
  const [draft, setDraft] = useState<FinishedDraft>(() => draftFromFinished(finishedAt, finishedPrecision));
  const [readDate, setReadDate] = useState("");
  const today = todayKst();
  const latest = latestReadDate(finishedAt, finishedPrecision, today);
  const change = useChangeFinished((value) => {
    setOpen(null);
    onChanged({ text: finishedChangedText(value) });
  });
  // 여러 날을 이어서 넣을 수 있게 추가한 뒤에도 열어 둔다
  const add = useAddFinishedLog((date) => {
    setReadDate("");
    onChanged({ text: `${formatMonthDay(date)}을 읽은 날로 추가했습니다.` });
  });
  const panelId = useId();
  const name = title ?? "이 책";
  const value = finishedValue(draft, today);

  const toggle = (next: "finished" | "read") => {
    change.reset();
    add.reset();
    setDraft(draftFromFinished(finishedAt, finishedPrecision));
    setReadDate("");
    setOpen(open === next ? null : next);
  };
  const edit = (patch: Partial<FinishedDraft>) => {
    change.reset();
    setDraft((d) => ({ ...d, ...patch }));
  };

  return (
    <div className={styles.root}>
      <div className={styles.actions}>
        <button
          type="button"
          className={styles.toggle}
          aria-label={`${name} 완독한 날 고치기`}
          aria-expanded={open === "finished"}
          aria-controls={panelId}
          onClick={() => toggle("finished")}
        >
          완독한 날 고치기
        </button>
        <button
          type="button"
          className={styles.toggle}
          aria-label={`${name} 읽은 날 추가`}
          aria-expanded={open === "read"}
          aria-controls={panelId}
          onClick={() => toggle("read")}
        >
          읽은 날 추가
        </button>
      </div>

      <div id={panelId} hidden={open === null}>
        {open === "finished" && (
          <form
            className={styles.panel}
            onSubmit={(e) => {
              e.preventDefault();
              if (value) change.mutate({ userBookId, cycleNo, value });
            }}
          >
            <div className={styles.actions} role="group" aria-label="완독한 때를 얼마나 아는지">
              {PRECISIONS.map(([precision, label]) => (
                <button
                  key={precision}
                  type="button"
                  className={styles.chip}
                  aria-pressed={draft.precision === precision}
                  onClick={() => edit({ precision })}
                >
                  {label}
                </button>
              ))}
            </div>
            {draft.precision === "DAY" ? (
              <input
                className={styles.input}
                type="date"
                aria-label="완독한 날"
                value={draft.date}
                max={today}
                onChange={(e) => edit({ date: e.target.value })}
              />
            ) : (
              <div className={styles.selects}>
                <select className={styles.input} aria-label="완독한 해" value={draft.year} onChange={(e) => edit({ year: e.target.value })}>
                  {finishedYears(today).map((y) => (
                    <option key={y} value={y}>
                      {y}년
                    </option>
                  ))}
                </select>
                {draft.precision === "MONTH" && (
                  <select
                    className={styles.input}
                    aria-label="완독한 달"
                    // 올해로 바꿔 고를 수 없는 달이 되면 다시 고르게 한다
                    value={value ? draft.month : ""}
                    onChange={(e) => edit({ month: e.target.value })}
                  >
                    <option value="" disabled>
                      달 고르기
                    </option>
                    {finishedMonths(draft.year, today).map((m) => (
                      <option key={m} value={m}>
                        {Number(m)}월
                      </option>
                    ))}
                  </select>
                )}
              </div>
            )}
            {change.error && (
              <p className={styles.error} role="alert">
                {finishedEditErrorMessage(change.error)}
              </p>
            )}
            <button type="submit" className={styles.primary} disabled={!value || change.isPending}>
              {change.isPending ? "저장하는 중…" : "저장"}
            </button>
          </form>
        )}

        {open === "read" && (
          <form
            className={styles.panel}
            onSubmit={(e) => {
              e.preventDefault();
              if (readDate) add.mutate({ userBookId, cycleNo, readDate });
            }}
          >
            <input
              className={styles.input}
              type="date"
              aria-label="읽은 날"
              value={readDate}
              max={latest}
              onChange={(e) => {
                add.reset();
                setReadDate(e.target.value);
              }}
            />
            <p className={styles.hint}>{formatMonthDay(latest)}까지 고를 수 있습니다. 쪽수와 메모는 책장의 그날에서 적을 수 있습니다.</p>
            {add.error && (
              <p className={styles.error} role="alert">
                {finishedEditErrorMessage(add.error)}
              </p>
            )}
            <button type="submit" className={styles.primary} disabled={!readDate || add.isPending}>
              {add.isPending ? "추가하는 중…" : "추가"}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
