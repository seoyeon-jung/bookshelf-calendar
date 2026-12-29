# 독서잉

> 하루가 책장 한 칸이 되는 독서 기록

달력의 하루가 책장 한 칸이 되고, 그날 읽은 책이 책등으로 꽂힙니다. 1년이 지나면 내가 읽은 책으로 채운 **2026 책장**이 남습니다.

**서비스**: https://doksoing.duckdns.org (카카오 로그인, 모바일 웹)

![독서잉](frontend/public/og-v2.png)

## 주요 기능

| 하루 기록 → 책등 | 2026 책장 | 빠른 등록 |
|---|---|---|
| ![하루 기록](docs/images/01-daily-log.gif) | ![2026 책장](docs/images/02-year-shelf.gif) | ![빠른 등록](docs/images/03-quick-add.gif) |
| 책을 고르고 쪽수·메모를 남기면 그날 칸에 책등이 꽂힙니다. 읽은 쪽수만큼 책등이 두꺼워집니다 | 올해 읽은 책이 월별 선반에 꽂힌 연간 책장 | 다 읽은 달만 고르고 검색해서 꽂기. 날짜를 몰라도 됩니다 |

| 공유 이미지 | 서재 | 로그아웃 |
|---|---|---|
| ![공유 이미지](docs/images/04-share-image.gif) | ![서재](docs/images/05-library.gif) | ![로그아웃](docs/images/06-logout.gif) |
| 2026 책장을 스토리(9:16)·피드(1:1) 이미지로 저장하거나 공유합니다. 이미지는 브라우저에서 그리고 서버로 보내지 않습니다 | 읽는 중·잠시 멈춤·완독·읽고 싶은 책을 실제 책등 이미지 책장으로 | 책장·서재 머리글에서 로그아웃 |

## 기술 스택

| 영역 | 사용 기술 |
|---|---|
| Backend | Java 21, Spring Boot 4, Spring Data JPA, Spring Security + 카카오 OAuth2, Caffeine, Flyway |
| Frontend | React 19, TypeScript, Vite, React Router 7, TanStack Query 5, CSS Modules |
| DB | MySQL 8 |
| Test | JUnit 5, Testcontainers(MySQL), GitHub Actions CI |
| 배포 | GCP Compute Engine, Docker Compose, Caddy(HTTPS 자동), DuckDNS |
| 외부 API | YES24 도서 검색, 카카오 로그인 |

## 구조

```
휴대폰 브라우저
   │ HTTPS
   ▼
Caddy ──── 정적 파일 (React 빌드)
   │ /api, /oauth2, /login/oauth2, /logout
   ▼
Spring Boot ──── MySQL 8
   │
   ├── 카카오 OAuth2
   └── YES24 도서 API (+ Caffeine 메모리 캐시)
```

GCP VM 한 대에서 `docker compose`로 세 컨테이너(caddy, backend, mysql)를 실행합니다. 외부에는 Caddy의 80/443만 열려 있습니다.

## 고민한 것

- **동시성**: "읽는 중"은 최대 10권. 동시에 여러 요청이 와도 지켜지도록 비관적 락을 쓰고, 실제 MySQL(Testcontainers)에서 동시 요청 테스트로 확인했습니다
- **외부 API 약관**: YES24 상품 정보(제목·저자·표지 등)는 DB에 저장할 수 없습니다. 그래서 ISBN·상품번호와 사용자가 만든 기록만 저장하고, 화면에 보여 줄 때 조회해서 짧은 메모리 캐시로만 보관합니다. 조회가 실패해도 독서 기록은 보입니다
- **성능**: 여러 권을 보여 주는 화면은 필요한 책을 모아서 조회하고(초당 호출 제한 준수), N+1을 없앴습니다. 인덱스는 EXPLAIN으로 측정한 뒤 정했습니다 ([측정 기록](docs/perf/reading-log-index.md))
- **보안**: `/api/me/**`는 로그인 사용자 기준으로만 처리하고, 다른 사용자의 리소스는 존재 여부도 드러내지 않게 404로 응답합니다. 쿠키 기반 CSRF 보호
- **삭제**: 하드 삭제. JPA cascade 대신 기록 → 회독 → 서재 순서로 벌크 삭제

## AI와 함께 개발한 방식

Claude Code를 팀원처럼 썼습니다. 규칙은 [`CLAUDE.md`](CLAUDE.md)에 두고, 이슈마다 **계획 → 승인 → 에이전트 구현 → 재검증 → 사람이 브라우저 확인 → PR** 순서로 진행했습니다. AI가 틀렸던 것과 내가 잡은 것은 날마다 [`docs/ai-workflow.md`](docs/ai-workflow.md)에 기록했습니다.

## 로컬 실행

```bash
# 1. 비밀값: backend/.env.example을 복사해 backend/.env에 카카오·YES24 키 입력 (커밋 금지)
# 2. MySQL
cd backend && docker compose up -d
# 3. 백엔드 (http://localhost:8080)
./gradlew bootRun
# 4. 프론트 (http://localhost:5173)
cd ../frontend && npm ci && npm run dev
```

테스트: `cd backend && ./gradlew test` (Docker 필요, Testcontainers)

## 배포

[`deploy/README.md`](deploy/README.md): GCP VM 준비 → DuckDNS → Docker → `deploy/.env` → 카카오 Redirect URI 등록 → `docker compose -f deploy/docker-compose.yml up -d --build`

배포 브랜치는 `main`입니다. `develop`에서 검증한 뒤 PR로 올리고 서버에서 `git pull` 후 다시 빌드합니다.

## 문서

- [ERD](docs/erd.dbml)
- [AI 활용 기록](docs/ai-workflow.md)
- [배포](deploy/README.md)

---

도서 정보 제공: [예스24](https://www.yes24.com)
