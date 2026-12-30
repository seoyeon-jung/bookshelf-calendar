# 독서잉

> 하루가 책장 한 칸이 되는 독서 기록

## 서비스 소개

달력의 하루가 책장 한 칸이 되고, 그날 읽은 책이 책등으로 꽂힙니다. 1년이 지나면 내가 읽은 책으로 채운 **2026 책장**이 남고, 이미지로 저장해 공유할 수 있습니다.

**서비스**: https://doksoing.duckdns.org (카카오 로그인, 모바일 웹)

![독서잉](frontend/public/og-v2.png)

## 주요 기능

| 2026 책장 | 빠른 등록 | 서재 디자인 |
|---|---|---|
| ![1월부터 4월까지 읽은 책이 달마다 한 칸씩 꽂힌 2026 책장 공유 이미지](docs/images/07-year-shelf.png) | ![고른 책 아래에서 다 읽은 달을 1월부터 12월, 기억 안 나요 중에 고르는 화면](docs/images/08-quick-add.png) | ![책가도, 참나무 책가도, 책거리, 비단 책가도 네 가지 서재 디자인을 고르는 화면](docs/images/09-shelf-themes.png) |
| 한 해 동안 읽은 책을 달마다 한 칸씩 꽂고, 스토리(9:16) 이미지로 저장하거나 공유합니다 | 책을 찾고 다 읽은 달만 고르면 꽂힙니다. 달이 기억나지 않아도 됩니다 | 책장 모양을 네 가지 중에서 고릅니다. 기록은 그대로입니다 |

공유 이미지는 브라우저에서 그리고 서버로 보내지 않습니다. 책이 많으면 여러 장으로 나눕니다.

- **하루 기록**: 책을 고르면 그날 칸에 책등이 꽂힙니다. 읽은 쪽수와 메모는 적고 싶을 때만 적습니다
- **서재**: 읽는 중·잠시 멈춤·완독·읽고 싶은 책을 상태별로 모아 봅니다
- **완독한 날 고치기**: 날짜, 달만, 기억 안 나요 중 하나로 언제든 고칩니다. 하루 기록의 읽은 날짜도 옮길 수 있습니다

<sub>도서 정보 제공: [예스24](https://www.yes24.com)</sub>

## 기술 스택

| 영역 | 사용 기술 |
|---|---|
| Backend | ![Java 21](https://img.shields.io/badge/Java%2021-437291?style=flat-square&logo=openjdk&logoColor=white) ![Spring Boot 4](https://img.shields.io/badge/Spring%20Boot%204-6DB33F?style=flat-square&logo=springboot&logoColor=white) ![Spring Security](https://img.shields.io/badge/Spring%20Security-6DB33F?style=flat-square&logo=springsecurity&logoColor=white) ![Spring Data JPA](https://img.shields.io/badge/Spring%20Data%20JPA-59666C?style=flat-square&logo=hibernate&logoColor=white) ![Flyway](https://img.shields.io/badge/Flyway-CC0200?style=flat-square&logo=flyway&logoColor=white) ![Caffeine](https://img.shields.io/badge/Caffeine-6F4E37?style=flat-square) |
| Frontend | ![React 19](https://img.shields.io/badge/React%2019-20232A?style=flat-square&logo=react&logoColor=61DAFB) ![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=flat-square&logo=typescript&logoColor=white) ![Vite](https://img.shields.io/badge/Vite-646CFF?style=flat-square&logo=vite&logoColor=white) ![React Router 7](https://img.shields.io/badge/React%20Router%207-CA4245?style=flat-square&logo=reactrouter&logoColor=white) ![TanStack Query 5](https://img.shields.io/badge/TanStack%20Query%205-FF4154?style=flat-square&logo=reactquery&logoColor=white) ![CSS Modules](https://img.shields.io/badge/CSS%20Modules-000000?style=flat-square&logo=cssmodules&logoColor=white) |
| DB | ![MySQL 8](https://img.shields.io/badge/MySQL%208-4479A1?style=flat-square&logo=mysql&logoColor=white) |
| Test · CI | ![JUnit 5](https://img.shields.io/badge/JUnit%205-25A162?style=flat-square&logo=junit5&logoColor=white) ![Testcontainers](https://img.shields.io/badge/Testcontainers-291A3F?style=flat-square) ![GitHub Actions](https://img.shields.io/badge/GitHub%20Actions-2088FF?style=flat-square&logo=githubactions&logoColor=white) |
| 배포 | ![Google Compute Engine](https://img.shields.io/badge/Google%20Compute%20Engine-4285F4?style=flat-square&logo=googlecloud&logoColor=white) ![Docker Compose](https://img.shields.io/badge/Docker%20Compose-2496ED?style=flat-square&logo=docker&logoColor=white) ![Caddy](https://img.shields.io/badge/Caddy-1F88C0?style=flat-square&logo=caddy&logoColor=white) |
| 외부 API | ![카카오 로그인](https://img.shields.io/badge/%EC%B9%B4%EC%B9%B4%EC%98%A4%20%EB%A1%9C%EA%B7%B8%EC%9D%B8-FFCD00?style=flat-square&logo=kakaotalk&logoColor=black) ![예스24 도서 API](https://img.shields.io/badge/%EC%98%88%EC%8A%A424%20%EB%8F%84%EC%84%9C%20API-0080FF?style=flat-square) |

## 아키텍처

![브라우저는 GCP VM의 Caddy에 HTTPS로 접속하고, Caddy는 정적 파일을 보내거나 API 요청을 Spring Boot로 넘긴다. Spring Boot는 MySQL, 카카오, 예스24 도서 API와 통신한다. 책 이미지는 브라우저가 예스24에서 직접 불러온다](docs/images/10-architecture.svg)

- 서비스 포트는 Caddy의 80/443만 외부에 열고, backend와 MySQL은 컨테이너끼리만 통신합니다
- 배포는 서버에서 [`deploy.sh`](deploy/deploy.sh)를 실행합니다. 하나라도 실패하면 멈춥니다. main에 병합하면 자동으로 실행하는 워크플로도 준비했지만 아직 켜지 않았습니다 ([배포 문서](deploy/README.md))

## 고민한 것

- **동시성**: "읽는 중"은 최대 10권입니다. 동시에 여러 요청이 와도 지켜지도록 비관적 락을 쓰고, 실제 MySQL(Testcontainers)에서 동시 요청 테스트로 확인했습니다
- **외부 API 약관**: 예스24 상품 정보(제목·저자·표지 등)는 DB에 저장할 수 없습니다. 그래서 ISBN·상품번호와 사용자가 만든 기록만 저장하고, 화면에 보여 줄 때 조회해서 짧은 메모리 캐시로만 보관합니다. 조회가 실패해도 독서 기록은 보입니다
- **날짜 고치기**: 완독한 날이나 읽은 날짜를 고칠 때 하루 기록, 앞뒤 회독과 순서가 뒤바뀌면 거절합니다. 날짜를 모르는 책은 지어낸 날짜를 저장하지 않고, 화면에서만 그 달의 날짜 칸에 나눠 꽂습니다
- **성능**: 여러 권을 보여 주는 화면은 필요한 책을 모아서 조회하고(초당 호출 제한 준수), N+1을 없앴습니다. 인덱스는 EXPLAIN으로 측정한 뒤 정했습니다 ([측정 기록](docs/perf/reading-log-index.md))
- **보안**: `/api/me/**`는 로그인 사용자 기준으로만 처리하고, 다른 사용자의 리소스는 존재 여부도 드러내지 않게 404로 응답합니다. 세션 쿠키를 쓰므로 CSRF 토큰도 검사합니다
- **안전한 배포**: 배포 전에 DB를 백업하고, 빌드가 성공했을 때만 컨테이너를 바꿉니다. DB 변경이 이미 적용됐을 수 있어 자동으로 되돌리지는 않습니다

## AI와 함께 개발한 방식

Claude Code를 팀원처럼 썼습니다. 규칙은 [`CLAUDE.md`](CLAUDE.md)에 두고, 이슈마다 **계획 → 승인 → 에이전트 구현 → 재검증 → 사람이 브라우저 확인 → PR** 순서로 진행했습니다. AI가 틀렸던 것과 내가 잡은 것은 날마다 [`docs/ai-workflow.md`](docs/ai-workflow.md)에 기록했습니다.
