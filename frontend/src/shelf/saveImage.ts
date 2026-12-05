/**
 * 만든 이미지 저장 (#54). 터치 기기에서 파일 공유가 되면 공유 시트, 아니면 PNG 다운로드.
 *
 * 공유 시트는 버튼을 누른 직후(사용자 제스처 안)에 열어야 하는 브라우저가 있어서,
 * 이 함수는 첫 await 전에 navigator.share를 부른다. 이미지 만들기(폰트 로드·toBlob)는 미리 끝내 두고 File을 넘긴다.
 */
export type SaveResult = "shared" | "downloaded" | "cancelled";

const isDomError = (error: unknown, name: string) => error instanceof DOMException && error.name === name;

// 공유 시트는 터치 기기(휴대폰·태블릿)에서만 쓴다. PC 브라우저도 파일 공유를 지원하지만(예: Windows 공유 창), PC에서는 바로 내려받는 편이 자연스럽다
const isTouchDevice = () => typeof window.matchMedia === "function" && window.matchMedia("(pointer: coarse)").matches;

export async function saveImage(file: File): Promise<SaveResult> {
  if (isTouchDevice() && typeof navigator.canShare === "function" && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return "shared";
    } catch (error) {
      // 사용자가 공유 시트를 닫은 것은 오류가 아니다
      if (isDomError(error, "AbortError")) return "cancelled";
      // 제스처가 끝났다고 거절되면 다운로드로 대신한다. 그 밖의 오류는 호출한 쪽에서 안내한다
      if (!isDomError(error, "NotAllowedError")) throw error;
    }
  }
  download(file);
  return "downloaded";
}

function download(file: File) {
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
