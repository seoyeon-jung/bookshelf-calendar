/**
 * 공유 이미지 저장·공유 확인 스크립트 (#87, #104 여러 장, 테스트 도구 없이 Node 내장 assert만 사용)
 * 실행: cd frontend && node scripts/check-save-image.ts
 * navigator·document·URL·setTimeout은 가짜로 바꿔 끼운다. 실패하면 assert 에러로 종료 코드 1이 된다.
 */
import assert from "node:assert/strict";
import { canShareImages, downloadImage, downloadImages, shareImages } from "../src/shelf/saveImage.ts";

let passed = 0;
async function check(name: string, fn: () => void | Promise<void>) {
  await fn();
  passed++;
  console.log(`ok - ${name}`);
}

const file = new File([new Uint8Array([1, 2, 3])], "독서잉-2026-책장-1.png", { type: "image/png" });
const files = [file, new File([new Uint8Array([4])], "독서잉-2026-책장-2.png", { type: "image/png" })];

type FakeNavigator = { canShare?: (data: ShareData) => boolean; share?: (data: ShareData) => Promise<void> };

/** navigator를 가짜로 바꾸고 share 호출을 기록한다 */
function fakeNavigator(opts: { canShare?: boolean; shareError?: unknown; noApi?: boolean }) {
  const shared: ShareData[] = [];
  const nav: FakeNavigator = opts.noApi
    ? {}
    : {
        canShare: () => opts.canShare ?? false,
        share: (data) => {
          shared.push(data);
          return opts.shareError === undefined ? Promise.resolve() : Promise.reject(opts.shareError);
        },
      };
  Object.defineProperty(globalThis, "navigator", { value: nav, configurable: true, writable: true });
  return shared;
}

/** 다운로드 링크(a[download])를 누른 기록 */
function fakeDocument() {
  const clicked: { href: string; download: string }[] = [];
  const doc = {
    createElement: () => {
      const a = {
        href: "",
        download: "",
        click: () => clicked.push({ href: a.href, download: a.download }),
        remove: () => {},
      };
      return a;
    },
    body: { append: () => {} },
  };
  Object.defineProperty(globalThis, "document", { value: doc, configurable: true, writable: true });
  URL.createObjectURL = () => "blob:fake";
  URL.revokeObjectURL = () => {};
  // 다운로드 뒤 URL 해제 타이머가 스크립트를 10초 붙잡지 않게 바로 실행한다
  globalThis.setTimeout = ((fn: () => void) => {
    fn();
    return 0;
  }) as unknown as typeof setTimeout;
  return clicked;
}

await check("이미지 저장: canShare가 true여도 공유 시트를 열지 않고 PNG를 내려받는다", () => {
  const shared = fakeNavigator({ canShare: true });
  const clicked = fakeDocument();
  downloadImage(file);
  assert.equal(shared.length, 0, "share를 부르면 안 됨");
  assert.deepEqual(clicked, [{ href: "blob:fake", download: file.name }]);
});

await check("공유하기 버튼 노출: canShare가 false거나 API가 없으면 false, true면 true", () => {
  fakeNavigator({ canShare: false });
  assert.equal(canShareImages(files), false);
  fakeNavigator({ noApi: true });
  assert.equal(canShareImages(files), false);
  fakeNavigator({ canShare: true });
  assert.equal(canShareImages(files), true);
});

await check("공유하기: navigator.share에 모든 장을 한 번에 넘기고, 첫 await 전에 부른다 (사용자 제스처 안)", async () => {
  const shared = fakeNavigator({ canShare: true });
  const pending = shareImages(files);
  assert.equal(shared.length, 1, "shareImages를 부른 즉시(동기) share가 불려야 함");
  assert.deepEqual(shared[0], { files });
  assert.equal(await pending, "shared");
});

await check("공유하기: 공유 시트를 닫으면(AbortError) 오류 없이 cancelled", async () => {
  fakeNavigator({ canShare: true, shareError: new DOMException("Share canceled", "AbortError") });
  assert.equal(await shareImages(files), "cancelled");
});

await check("공유하기: 그 밖의 오류(NotAllowedError 포함)는 던져서 화면이 안내하게 하고, 내려받지 않는다", async () => {
  for (const error of [new DOMException("not allowed", "NotAllowedError"), new DOMException("x", "DataError"), new TypeError("x")]) {
    fakeNavigator({ canShare: true, shareError: error });
    const clicked = fakeDocument();
    await assert.rejects(shareImages(files), (e: unknown) => e === error);
    assert.equal(clicked.length, 0);
  }
});

await check("모두 저장 (#142): 모든 장을 순서대로 한 번씩 내려받고 공유 시트는 열지 않는다", async () => {
  const shared = fakeNavigator({ canShare: true });
  const clicked = fakeDocument();
  await downloadImages(files);
  assert.deepEqual(clicked.map((c) => c.download), files.map((f) => f.name));
  assert.equal(shared.length, 0);
});

console.log(`\n${passed}개 통과`);
