# 운영 이미지: 빌드(JDK 21) → 실행(JRE 21, 비루트 사용자, prod 프로필)
# 서버(ARM64)에서 직접 빌드하는 것을 기준으로 한다: docker compose -f deploy/docker-compose.yml build

FROM eclipse-temurin:21-jdk AS build
WORKDIR /workspace

# 의존성 레이어: 빌드 스크립트만 먼저 복사해 소스가 바뀌어도 의존성 다운로드를 캐시로 재사용한다
COPY gradlew settings.gradle build.gradle ./
COPY gradle gradle
RUN sh ./gradlew dependencies --no-daemon > /dev/null

COPY src src
# 테스트는 CI와 로컬에서 실행한다 (Testcontainers가 필요해 이미지 빌드 안에서는 돌리지 않는다)
RUN sh ./gradlew bootJar -x test --no-daemon \
	&& find build/libs -name '*.jar' ! -name '*-plain.jar' -exec cp {} app.jar \;

FROM eclipse-temurin:21-jre
RUN groupadd --system app && useradd --system --gid app --no-create-home app
WORKDIR /app
COPY --from=build --chown=app:app /workspace/app.jar app.jar
USER app

ENV SPRING_PROFILES_ACTIVE=prod \
	TZ=Asia/Seoul
EXPOSE 8080
ENTRYPOINT ["java", "-jar", "/app/app.jar"]
