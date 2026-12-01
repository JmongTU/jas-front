# jas-front 이미지 : Node 린트 · 빌드 → nginx 실행 (8080)
# API 주소는 빌드 때 JS 에 들어감 (--build-arg VITE_API_BASE_URL). 비밀값 넣지 말 것

FROM node:24-slim AS build
WORKDIR /src

COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

COPY . .
ARG VITE_API_BASE_URL=http://localhost:8072
ENV VITE_API_BASE_URL=${VITE_API_BASE_URL}
RUN npm run lint && npm run build


FROM nginxinc/nginx-unprivileged:1.27-alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /src/dist /usr/share/nginx/html

EXPOSE 8080
