# Stage 1: フロントエンドビルド
FROM node:24-alpine AS frontend-build
WORKDIR /app
COPY frontend/package*.json frontend/
# CI と同じく npm ci で入れる。package-lock.json と package.json がずれていたら、ここで止まる（#341）
RUN cd frontend && npm ci
COPY frontend/ frontend/
# ためし用ページ（/try、#184）も一緒に作る。仮のデータだけで動き、サーバーのAPIは使わない
RUN cd frontend && npm run build && npm run build:try

# Stage 2: バックエンドビルド
# Go の版は backend/go.mod の go と同じにする（CI もこの版でビルド・テストする、#224）
FROM golang:1.27.5-alpine AS backend-build
WORKDIR /app
COPY backend/go.mod backend/go.sum backend/
RUN cd backend && go mod download
COPY backend/ backend/
RUN cd backend && CGO_ENABLED=0 GOOS=linux go build -o /app/server .

# Stage 3: 実行環境
# 土台の版は決めておく（latest だとビルドのたびに変わりうる、#280）。上げるときはここを直す
FROM alpine:3.25
RUN apk add --no-cache ca-certificates tzdata \
    && adduser -D -H -u 10001 app
WORKDIR /app
# ファイルの持ち主は root のまま（サーバーは読むだけで、ファイルを書かない）
COPY --from=backend-build /app/server ./
COPY --from=frontend-build /app/frontend/dist ./frontend/dist
COPY --from=frontend-build /app/frontend/dist-try ./frontend/try
# root では動かさない（#280）
USER app
EXPOSE 8080
CMD ["./server"]
