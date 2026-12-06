# 운영 이미지: 빌드(node 24) → 서빙(caddy 2, /srv에 dist)
# Caddyfile은 이미지에 넣지 않고 deploy/Caddyfile을 마운트한다

FROM node:24 AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM caddy:2
COPY --from=build /app/dist /srv
