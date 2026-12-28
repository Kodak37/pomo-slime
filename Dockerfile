# Stage 1: フロントエンドビルド
FROM node:24-alpine AS frontend-build
WORKDIR /app
COPY frontend/package*.json frontend/
RUN cd frontend && npm install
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
FROM alpine:latest
RUN apk add --no-cache ca-certificates tzdata
WORKDIR /app
COPY --from=backend-build /app/server ./
COPY --from=frontend-build /app/frontend/dist ./frontend/dist
COPY --from=frontend-build /app/frontend/dist-try ./frontend/try
EXPOSE 8080
CMD ["./server"]
