# 운영 배포 (GCP Compute Engine + docker compose + Caddy + DuckDNS)

구성: `mysql`(8.4, 외부 포트 없음) + `backend`(Spring Boot, prod 프로필, 외부 포트 없음) + `caddy`(80/443, HTTPS 자동, 프론트 정적 파일).
이미지는 서버(x86_64)에서 직접 빌드한다. 배포 브랜치는 `main`이다 (develop → main PR 머지 후).

## 1. 서버 준비

1. GCP 무료 체험(크레딧 $300, 90일) 가입 → 프로젝트 생성
   - **결제 > 예산 및 알림**에서 예산 알림을 건다 (예: $10, $50). 무료 체험은 직접 유료로 업그레이드하기 전에는 자동 결제되지 않는다
2. Compute Engine > VM 인스턴스 > 인스턴스 만들기
   - 리전: **asia-northeast3 (서울)**
   - 머신: **E2 / e2-standard-2 (vCPU 2, 메모리 8GB)** (gradle 빌드 + MySQL + JVM이 함께 돈다. 최소 6GB)
   - 부팅 디스크: **Ubuntu 24.04 LTS (x86/64)**, 30GB
   - 방화벽: **HTTP 트래픽 허용**, **HTTPS 트래픽 허용** 체크. 3306·8080 규칙은 만들지 않는다
3. 외부 IP 고정: VPC 네트워크 > IP 주소에서 VM의 임시(Ephemeral) 외부 IP를 **고정(Static)으로 승격**한다. 고정하지 않으면 VM을 재시작할 때 IP가 바뀌어 DuckDNS를 다시 바꿔야 한다
4. 접속: VM 목록의 **SSH** 버튼(브라우저 SSH). Ubuntu 이미지는 OS 방화벽(ufw)이 꺼져 있어 VPC 방화벽만 열면 된다
5. Docker Engine + compose 플러그인 설치 (docs.docker.com의 Ubuntu apt 저장소 방법), 그다음
   ```bash
   sudo usermod -aG docker $USER   # SSH 창을 닫고 다시 접속
   docker compose version
   ```

## 2. 도메인 (DuckDNS)

1. duckdns.org에서 서브도메인을 만들고 IP를 인스턴스 공인 IP로 지정
2. **IP 반영을 `nslookup <서브도메인>.duckdns.org`로 확인한 뒤에** compose up 한다.
   DNS가 반영되기 전에 띄우면 Let's Encrypt 발급이 실패하고, 실패가 반복되면 재시도 제한에 걸린다

## 3. 코드·비밀값

```bash
git clone <저장소 주소> bookshelf-calendar
cd bookshelf-calendar
git checkout main
cp deploy/.env.example deploy/.env
chmod 600 deploy/.env
vi deploy/.env   # DOMAIN(https:// 없이), DB_*, KAKAO_*, YES24_API_KEY
```

- `deploy/.env`는 커밋하지 않는다 (`.gitignore`의 `**/.env`)
- YES24 키에 **호출 IP 제한(허용 IP 등록)이 있는지** YES24 개발자 콘솔에서 확인한다. 있으면 서버 공인 IP를 등록한다

## 4. 빌드·실행

저장소 루트에서:

```bash
docker compose -f deploy/docker-compose.yml up -d --build
docker compose -f deploy/docker-compose.yml logs -f
```

- backend 로그: `The following 1 profile is active: "prod"`, Flyway `Successfully applied`, `Started BackendApplication`
- caddy 로그: 인증서 발급(`certificate obtained successfully`)
- 업데이트: `git pull` → 같은 `up -d --build`
- **`caddy-data` 볼륨은 지우지 않는다** (`down -v` 금지). 인증서가 들어 있어 지우면 재발급하고 발급 제한에 걸릴 수 있다. `mysql-data`도 마찬가지로 독서 기록이 들어 있다

### 메모리가 작을 때 (6GB 미만 머신을 쓸 경우)

서버에서 gradle 빌드가 메모리 부족으로 실패하면, jar는 CPU 아키텍처와 무관하므로 로컬에서 `cd backend && ./gradlew bootJar`로 만든 jar를 서버로 옮겨 실행 단계만 쓰는 방법이 있다. 이 경우 Dockerfile을 jar 복사용으로 바꿔야 하므로 필요할 때 따로 작업한다 (기본은 서버 빌드).

## 5. 카카오 디벨로퍼스 등록

- 앱 > 플랫폼 > Web 사이트 도메인: `https://<DOMAIN>`
- 카카오 로그인 > Redirect URI: `https://<DOMAIN>/login/oauth2/code/kakao`
  (backend가 `X-Forwarded-Proto`로 https 주소를 만든다: `server.forward-headers-strategy: framework`)

## 6. 배포 뒤 확인 목록

휴대폰 웹에서:

- [ ] 카카오 로그인 → 검색 → 담기 → 기록 → 책장 → 연간 책장 → 공유 이미지 → 로그아웃
- [ ] 아무 화면에서나 새로고침해도 404가 아님

서버·외부에서:

- [ ] MySQL 3306이 외부에서 닫힘: 다른 네트워크에서 `nc -vz <DOMAIN> 3306` 실패, `docker compose -f deploy/docker-compose.yml ps`에서 mysql에 `0.0.0.0:` 공개 포트 없음
- [ ] `/dev` 404: `curl -s -o /dev/null -w '%{http_code}' https://<DOMAIN>/dev/login` → `404` (Caddy에서 차단)
- [ ] backend에도 개발 로그인 없음: `docker compose -f deploy/docker-compose.yml exec caddy wget -S -O- http://backend:8080/dev/login` → `401` (local 프로필 전용 체인이 없어 인증 필요 경로가 됨)
- [ ] 로그에 YES24 상품 정보가 없음: 검색·책장 조회 뒤 `docker compose -f deploy/docker-compose.yml logs backend | grep -c '<검색한 책 제목>'` → `0`
