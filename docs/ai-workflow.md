# AI 에이전트 활용 기록

## 2026-11-30

### 내가 잡은 것
- PR이 main으로 향함 → CLAUDE.md의 develop 규칙을 근거로 지적, develop 생성·PR base 변경
- PR 본문이 비어 있음 → 템플릿 파일이 0바이트였던 것을 발견하게 함
- "실패 PR로 보호 규칙 시험"의 실익을 되물음 → 필수 체크 이름 일치·enforce_admins로 이미 증명됨을 확인하고 생략
- 개발용 로그인을 API로 만들지 않도록 범위를 좁힘, 오류 응답을 공통 JSON + ErrorCode enum으로 통일하도록 방향 지정

### AI가 틀렸던 것 (스스로 정정 포함)
- Docker 500 원인을 "CLI·엔진 API 버전 불일치"로 추정 → 버전이 같았음. 백엔드 로그의 "no route to host"로 정정
- `docker --version`만으로는 엔진 상태를 알 수 없음 (클라이언트 버전만 출력) → Server 항목으로 확인하도록 정정
- .env 키 검사 정규식 `^[A-Z_]+=`에 숫자가 빠져 YES24_API_KEY를 "없음"으로 오판 → 에이전트가 원인 발견
- 에이전트 위임 프롬프트에 "Member 엔티티를 이번에 처음 추가"라고 잘못 적음 (#3에서 이미 생성) → 에이전트가 발견
- 에이전트가 .env 줄 끝 형식 확인용 `tail -c 2`로 값 일부를 도구 출력에 노출 → 이후 값이 찍힐 수 있는 명령 자체를 금지

### AI가 잡아낸 것
- build.gradle의 Spring Boot 4.2.0이 CLAUDE.md의 "Spring Boot 3"과 다름 (변경 금지 항목이라 멈추고 질문)
- mysql:latest가 MySQL 8이 아님 (26.10 innovation) → 8.4 고정
- GitHub PR ref는 force push로 지워지지 않음 → public 전환 전에 저장소 이전안 제시
- Spring Security 7.2에서 AntPathRequestMatcher 제거, csrf.spa()만으로는 XSRF-TOKEN 쿠키가 발급되지 않는 요청이 있음 (jar로 확인)
- client.ts의 headers 덮어쓰기 버그

## 2026-12-01

### 내가 잡은 것
- 카카오 닉네임이 "독서잉 독자"로 저장됨 → 동의항목이 '선택'이었던 것을 확인하고 '필수'로 변경 (실제 반영 확인은 런칭 체크리스트로)
- YES24 공식 문서를 확인하게 함 → 첫 계획의 "404는 전부 장애" 처리를 errorCode 우선 분기로 바꿈 (SEARCH_001은 빈 결과)
- 도서 정보 캐시 TTL을 약관의 "짧은 TTL" 해석으로 1시간으로 결정
- 실제 서버로 직접 수동 확인 → 한글 검색어 500(CP949 인코딩)을 발견, 400으로 고치게 함
- 서재 담기 첫 상태를 WISH·READING으로 범위를 정함, 다른 사용자 동시 추가 테스트를 이번 PR에 넣도록 결정
- ISBN 중복 위험에 대해 바로 고치지 않고 "해결 방법부터 찾아서 알려줘"로 확인 절차를 먼저 받음

### AI가 틀렸던 것 (스스로 정정 포함)
- 캐시 경쟁 조건 1차 수정(A안: get 직후 실패면 재조회)이 자기 요청의 빠른 실패까지 오인해 외부 호출이 1번 더 나감 → 3회 반복 실행으로 발견, A'안(요청 전 getIfPresent)으로 교체
- TTL 테스트를 로컬 반복 통과만 보고 완료 처리 → CI에서 실패. Caffeine이 완료 콜백에서 write time을 기록하는 것을 놓침
- 응답에 내부 정보가 없는지 보는 단언에 "RATE_"를 넣음 → 공개 코드 BOOK_SEARCH_RATE_LIMITED와 겹쳐 실패 (RATE_001·RATE_002로 좁힘)
- 한글 검색 테스트를 MockMvc로만 검증 → 실제 Tomcat 디코딩 경로는 검증하지 못함
- #11의 405 테스트에 csrf() 헬퍼를 씀 (CsrfLogoutTest 주석에 이미 경고가 있었음) → #13에서 컨텍스트 오염으로 22개 실패
- 수동 확인 안내 실수: Git Bash의 node 별칭(winpty) 때문에 파이프 실패, `<itemId>` 자리표시자를 그대로 둬 bash 리다이렉트로 해석됨, local 프로필 없이 띄운 서버에서 /dev/login 안내

### AI가 잡아낸 것
- Spring Security 테스트의 csrf() 헬퍼가 spa() 쿠키 CSRF와 맞지 않음 → 실제 쿠키 → 헤더 흐름으로 테스트
- 가상 스레드에서 synchronized 안 sleep은 pinning → ReentrantLock 안에서는 예약 계산만
- 읽을 수 없는 요청 본문(깨진 JSON, 없는 enum 값)이 500으로 나가던 것 → 400
- IDENTITY 전략에서 UNIQUE 위반을 트랜잭션 안에서 잡으면 UnexpectedRollbackException → 트랜잭션 밖에서 잡는 구조
- 서로 다른 itemId가 같은 ISBN13을 가지면 500이 날 수 있는 위험 (확인 절차 제시)
- IntelliJ 프로젝트 JDK가 17로 설정되어 있음 (Java 21 문법 오류의 원인)
