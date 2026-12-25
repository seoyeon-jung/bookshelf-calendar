/**
 * 만든 이미지 저장·공유 (#54, #87, #104 여러 장). "이미지 저장"은 항상 PNG 다운로드, "공유하기"는 파일 공유를 지원할 때만.
 * (#87 전에는 휴대폰에서 저장을 누르면 공유 시트가 열렸는데, 안드로이드 공유 시트에는 갤러리 저장이 없어 둘을 나눴다)
 *
 * 공유 시트는 버튼을 누른 직후(사용자 제스처 안)에 열어야 하는 브라우저가 있어서,
 * shareImages는 첫 await 전에 navigator.share를 부른다. 이미지 만들기(폰트 로드·toBlob)는 미리 끝내 두고 File을 넘긴다.
 */
export type ShareResult = "shared" | "cancelled";

const isDomError = (error: unknown, name: string) => error instanceof DOMException && error.name === name;

/** 이 파일들을 한 번에 공유 시트로 보낼 수 있는지 ("공유하기" 버튼 노출 조건) */
export function canShareImages(files: File[]): boolean {
  return typeof navigator !== "undefined" && typeof navigator.canShare === "function" && navigator.canShare({ files });
}

export async function shareImages(files: File[]): Promise<ShareResult> {
  try {
    await navigator.share({ files });
    return "shared";
  } catch (error) {
    // 사용자가 공유 시트를 닫은 것은 오류가 아니다. 그 밖의 오류는 호출한 쪽에서 안내한다
    if (isDomError(error, "AbortError")) return "cancelled";
    throw error;
  }
}

export function downloadImage(file: File) {
  const url = URL.createObjectURL(file);
  const a = document.createElement("a");
  a.href = url;
  a.download = file.name;
  document.body.append(a);
  a.click();
  a.remove();
  // 다운로드가 시작된 뒤에 해제한다
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** 내려받기 사이 간격(ms). 한꺼번에 시작하면 브라우저가 뒤의 것을 버리기도 한다 */
const DOWNLOAD_GAP = 400;

/** 여러 장을 차례로 모두 내려받는다 (#142) */
export async function downloadImages(files: File[]): Promise<void> {
  for (const [i, file] of files.entries()) {
    if (i > 0) await new Promise((resolve) => setTimeout(resolve, DOWNLOAD_GAP));
    downloadImage(file);
  }
}
