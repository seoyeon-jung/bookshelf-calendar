# 독서잉 (bookshelf-calendar)

하루가 책장 한 칸이 되고, 그날 읽은 책이 책등으로 꽂히는 달력형 독서 기록 서비스.

- 12/7 발표, 12월 중순 공개. 핵심은 '2026 책장'(완독 월 빠른 등록 + 공유 이미지)
- 기획서·개발 보드·개발 일지: 노션 '독서잉 (책장 캘린더)' 페이지 (notion MCP로 읽기)
- 디자인 시안: Claude 디자인 캔버스 '책장 캘린더 리디자인 시안'

## 구조

- backend/: Java 21, Spring Boot 4, Spring Data JPA, MySQL 8, Spring Security + 카카오 OAuth2, Caffeine
- frontend/: Vite + React + TypeScript, React Router, TanStack Query, CSS 변수 + CSS Modules
- docs/: erd.dbml, ai-workflow.md
- 변경 금지 (에러 해결을 위해서도 바꾸지 말고 질문): Java 21, Spring Boot 4, MySQL 8, React + TypeScript + Vite

## 명령어 (Windows + Git Bash, 경로는 /)

- backend: `cd backend && ./gradlew test`, `./gradlew bootRun`
- frontend: `cd frontend && npm run dev`, `npm run build`
- 완료 기준: 바꾼 쪽의 테스트 통과 + 빌드 성공. 실제로 실행해서 확인하기 전에는 완료라고 하지 않는다

## 작업 방식

1. 계획 먼저
   - 다음 중 하나면 코드를 고치기 전에 계획을 5줄 이내로 보여주고 승인을 받는다:
     파일 3개 이상 변경 / DB 스키마 / 보안·인증 / 동시성 / 외부 API
   - 계획에는 "변경할 파일 목록 + 변경 방법 요약"을 넣는다
   - 그 외 작은 수정(오타·문구·주석, 파일 1~2개의 단순 수정)은 바로 진행해도 된다
   - 설계 선택이 필요한 문제는 해결책 2~3개를 장단점과 함께 제시한다
2. 최소 범위
   - 요청한 작업에 필요한 파일만 수정한다
   - 관련 없는 리팩터링, 이름 변경, 포맷 정리는 하지 않는다
   - 새 라이브러리·의존성이 필요하면 먼저 질문한다
3. 수정 후 보고
   - 빌드·테스트 명령을 실제로 실행하고 결과를 보여준다
   - 실행하지 못했다면 "실행하지 않음"이라고 밝히고, 성공했다고 말하지 않는다
   - 변경한 파일 목록과, 내가 직접 확인할 체크 항목을 함께 알려준다
4. 확실하지 않은 것
   - 추측이 섞인 문장 앞에는 [추측]이라고 표시한다
   - 확실하지 않은 설정·API·라이브러리는 지어내지 말고 먼저 질문한다
5. 설명
   - 한국어로 답한다
   - 새로 쓰는 개념이나 기술은 한두 문장으로 "왜 쓰는지"를 함께 설명한다 (면접에서 설명할 수 있도록)

## 에러 대응

- 에러가 나면 바로 고치지 말고 원인을 먼저 설명한다
- 테스트를 삭제하거나 기준을 약하게 바꿔서 통과시키지 않는다. 기존 테스트 수정이 필요하면 이유를 먼저 말하고 PR에 적는다

## 도메인 규칙

- book: 도서 식별자만 저장. source = YES24 | CUSTOM, isbn13 UNIQUE(NULL 허용), yes24_item_id. 제목·저자 등 정보 컬럼은 CUSTOM 책(사용자가 직접 입력)에만 채운다
- user_book: UNIQUE(user_id, book_id), status = READING | PAUSED | DONE | WISH
- reading_cycle(회독): 재독은 DONE에서만 새 cycle. finished_precision = DAY | MONTH
- reading_log: UNIQUE(cycle_id, read_date), INDEX(user_id, read_date), 미래 날짜 금지
- READING은 최대 10권. 동시 요청에서도 지켜져야 한다 (1차: 비관적 락)
- 삭제는 하드 삭제. JPA cascade REMOVE 금지 → log → cycle → user_book 순서로 벌크 삭제
- CUSTOM 책은 owner_user_id 검증 후에만 사용

## 보안

- /api/me/\*\* 는 로그인 사용자 기준. 요청의 userId를 믿지 않는다
- 다른 사용자의 리소스 ID 접근은 404 (존재 여부를 드러내지 않음)
- 엔티티를 API 응답으로 직접 반환하지 않는다 (DTO)
- 키는 backend/.env에만. 프론트에 키를 두지 않는다. .env는 절대 커밋하지 않는다

## 외부 API: YES24 (약관 + 2026-11-30 YES24 답변 기준)

- 호출은 BookSearchClient 인터페이스로만. 헤더 X-Api-Key, 쿼리는 UTF-8 인코딩 (한글 검색 테스트 필수)
- DB에 계속 저장해도 되는 것: ISBN13, YES24 상품번호(itemId), 사용자가 직접 만든 데이터(서재 상태, 회독, 하루 기록, 읽은 쪽수, 평점, 메모)
- DB에 저장 금지 (30일 갱신·미사용 삭제를 해도 안 됨): 제목, 부제, 저자, 출판사, 출간일, 쪽수, 판형, 분류, 가격, 별점, 책 소개 등 상품 정보와 표지·책등 이미지(URL 포함)
- 상품 정보는 화면에 표시할 때 YES24에서 조회하고, 메모리 캐시(Caffeine, 짧은 TTL)로만 보관한다. DB·파일·로그에 남기지 않는다
- 여러 권을 표시하는 화면은 필요한 책을 모아서 조회하되 초당 10건, 일 2만 건을 넘지 않게 제한한다 (429 처리)
- 조회가 실패해도 독서 기록은 그대로 보여주고, 책 정보 자리는 대체 표시한다
- 검색 결과는 isbn13이 978/979로 시작하는 것만 (달력·굿즈 제외)
- 책 정보가 보이는 화면에 "도서 정보 제공: 예스24" + 각 책의 예스24 상품 상세 링크(https://www.yes24.com/product/goods/{itemId}). 목록 화면은 하단에 출처 한 번이면 된다
- 공유 이미지에 책 제목을 넣는 것은 허용 (이미지 안 출처 기준은 없음, 작게 표기)
- YES24에서 받은 도서 정보를 외부 LLM 등 제3자에게 보내지 않는다 (약관 제6조 ③2호 다목, 제3자 제공 금지)
- 테스트는 src/test/resources/yes24/\*.json 샘플로. 테스트에서 실제 API를 호출하지 않는다

## 테스트

- 통합 테스트는 Testcontainers MySQL. 동시성 테스트는 실제 MySQL에서
- 핵심 로직(동시성, 소유권, 삭제)은 테스트 없이 완료하지 않는다

## 프론트

- 색·폰트는 src/styles/tokens.css 변수만 사용 (하드코딩 금지)
- 모바일 우선(390px), 터치 영역 44px 이상
- API 호출은 src/api를 통해서만

## Git

- main에 직접 커밋하지 않는다. (main: 배포하는 브랜치 / develop : 개발 이후 develop 브랜치에 전부 병합 / 추후에 devleop -> main 병합하여 1.0 배포 예정)
- 이슈 단위 브랜치: feat/#번호-설명, fix/#번호-설명, exp/#번호-방식
- 작업 브랜치 안에서는 작은 단위로 커밋해도 된다. push, PR 생성, 머지는 내가 요청할 때만 한다
- 커밋 메시지: feat:, fix:, refactor:, test:, docs:, chore: 접두어 + 한국어 요약 (chore는 설정·빌드)
- PR은 템플릿을 채우고, "선택한 방식과 이유"는 초안만 쓴다 (최종 작성은 사람)
