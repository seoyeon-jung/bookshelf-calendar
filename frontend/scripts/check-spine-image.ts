/**
 * 책등 이미지 공용 판정 확인 스크립트 (#79, 서재·월간·연간 책장 공용. 테스트 도구 없이 Node 내장 assert만 사용)
 * 실행: cd frontend && node scripts/check-spine-image.ts
 * 실패하면 assert 에러로 종료 코드 1이 된다.
 */
import assert from "node:assert/strict";
import {
  PLACEHOLDER_RATIO,
  imageStatus,
  isPlaceholderSpine,
  ratioWidth,
  widthCapFor,
} from "../src/shelf/spineImage.ts";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  passed++;
  console.log(`ok - ${name}`);
}

check("플레이스홀더 판정: 폭/높이가 0.35보다 넓으면(또는 크기를 모르면) 진짜 책등이 아니다", () => {
  assert.equal(PLACEHOLDER_RATIO, 0.35);
  assert.equal(isPlaceholderSpine(30, 600), false);
  assert.equal(isPlaceholderSpine(70, 200), false); // 0.35 딱 = 책등으로 본다
  assert.equal(isPlaceholderSpine(71, 200), true);
  assert.equal(isPlaceholderSpine(500, 500), true); // 정사각 "이미지 준비중"
  assert.equal(isPlaceholderSpine(0, 0), true);
  assert.equal(isPlaceholderSpine(10, 0), true);
});

check("이미지 상태: 불러오기 전 loading, 진짜 책등 ok, 플레이스홀더·실패 fallback", () => {
  assert.equal(imageStatus(undefined), "loading");
  assert.equal(imageStatus({ kind: "loaded", naturalWidth: 30, naturalHeight: 300 }), "ok");
  assert.equal(imageStatus({ kind: "loaded", naturalWidth: 300, naturalHeight: 300 }), "fallback");
  assert.equal(imageStatus({ kind: "loaded", naturalWidth: 0, naturalHeight: 0 }), "fallback");
  assert.equal(imageStatus({ kind: "failed" }), "fallback");
});

check("비율 폭: 이미지 폭/높이 × 책등 높이를 반올림 (하한·상한 없음, 화면마다 따로 정한다)", () => {
  assert.equal(ratioWidth(40, 200, 150), 30);
  assert.equal(ratioWidth(40, 200, 169), 34);
  assert.equal(ratioWidth(30, 300, 50), 5);
  assert.equal(ratioWidth(10, 200, 50), 3); // 2.5 → 3
});

check("폭 상한: 책등 높이 × 0.35 내림 (정수 계산, 소수 오차 없음)", () => {
  assert.equal(widthCapFor(150), 52);
  assert.equal(widthCapFor(120), 42);
  assert.equal(widthCapFor(180), 63);
  assert.equal(widthCapFor(50), 17);
  assert.equal(widthCapFor(58), 20);
});

console.log(`\n${passed}개 확인 통과`);
