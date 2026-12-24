/**
 * 프로필 화면 계산 (#111): 닉네임 규칙, 가입한 날 문구, 독서 요약 숫자.
 * 이미 있는 응답(올해 책장·서재 목록)만 쓴다. 책 제목 같은 도서 정보는 쓰지 않아 출처 표기가 필요 없다
 * (Node 확인 스크립트에서도 import하므로 다른 파일을 import하지 않는다)
 */

/** 서버 UpdateMeRequest와 같은 규칙 */
export const NICKNAME_MAX = 20;
export const NICKNAME_RULE = `닉네임은 1~${NICKNAME_MAX}자로 적어 주세요.`;

/** 글자 수. 이모지도 서버처럼 코드 포인트로 센다 */
export function nicknameLength(text: string): number {
  return [...text.trim()].length;
}

/** 보낼 수 있으면 null, 아니면 안내 문구. 보이지 않는 글자 같은 드문 경우는 서버가 한 번 더 거른다 */
export function nicknameError(text: string): string | null {
  const length = nicknameLength(text);
  return length >= 1 && length <= NICKNAME_MAX ? null : NICKNAME_RULE;
}

/** "2026-12-05" → "2026년 12월 5일부터 함께했습니다" */
export function joinedText(joinedAt: string): string {
  const [year, month, day] = joinedAt.split("-").map(Number);
  return `${year}년 ${month}월 ${day}일부터 함께했습니다`;
}

/** 계산에 필요한 필드만 */
export type YearSummaryInput = {
  year: number;
  summary: { totalFinished: number; mostReadMonths: number[]; mostReadCount: number; rereadBooks: number };
};

export type ProfileStat = { label: string; value: string; to: string };

/** 올해 숫자: 누르면 올해 책장으로 간다 */
export function yearStats({ year, summary }: YearSummaryInput): ProfileStat[] {
  const { totalFinished, mostReadMonths, rereadBooks } = summary;
  return [
    { label: `${year}년에 완독`, value: `${totalFinished}권`, to: "/year" },
    { label: "가장 많이 읽은 달", value: mostReadText(mostReadMonths), to: "/year" },
    { label: "올해 다시 읽은 책", value: `${rereadBooks}권`, to: "/year" },
  ];
}

/** 없으면 "-", 1~2달은 모두, 3달 이상이면 "3월 외 2달" */
function mostReadText(months: number[]): string {
  if (months.length === 0) return "-";
  if (months.length <= 2) return months.map((m) => `${m}월`).join("·");
  return `${months[0]}월 외 ${months.length - 1}달`;
}

/** 서재 숫자: 누르면 서재로 간다. 읽는 중·잠시 멈춤은 늘 보이고, 읽고 싶은 책은 그 칸을 펼쳐서 연다 */
export function libraryStats(books: { status: "READING" | "PAUSED" | "DONE" | "WISH" }[]): ProfileStat[] {
  const count = (status: string) => `${books.filter((b) => b.status === status).length}권`;
  return [
    { label: "읽는 중", value: count("READING"), to: "/library" },
    { label: "잠시 멈춤", value: count("PAUSED"), to: "/library" },
    { label: "읽고 싶은 책", value: count("WISH"), to: "/library?tab=wish" },
  ];
}
