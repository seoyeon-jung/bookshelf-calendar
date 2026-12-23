/**
 * 배포 전 확인 (#126). 비워 둔 채 배포하면 안 되는 값을 본다. main 병합 전에 실행하고, 실패하면 채운 뒤 배포한다.
 * 실행: cd frontend && node scripts/check-release.ts
 */
import assert from "node:assert/strict";
import { CONTACT_EMAIL, EFFECTIVE_DATE, PRIVACY_OFFICER } from "../src/legal/contact.ts";

assert.match(CONTACT_EMAIL, /^[^\s@]+@[^\s@]+\.[^\s@]+$/, "src/legal/contact.ts의 CONTACT_EMAIL(문의 이메일)을 채워 주세요");
assert.ok(PRIVACY_OFFICER.trim(), "개인정보 보호책임자가 비어 있습니다");
assert.match(EFFECTIVE_DATE, /^\d{4}년 \d{1,2}월 \d{1,2}일$/, "시행일 형식을 확인해 주세요");
console.log("ok - 문의 이메일, 보호책임자, 시행일이 채워져 있다");
