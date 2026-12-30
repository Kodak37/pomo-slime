package handler

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"

	"pomodoro-slime/model"
)

// 返事は種類を JSON と名乗り、状態と中身がそのまま返る（#248）
func TestWriteJSON(t *testing.T) {
	rec := httptest.NewRecorder()
	WriteJSON(rec, http.StatusCreated, map[string]int{"n": 3})
	if rec.Code != http.StatusCreated {
		t.Errorf("状態 = %d（ほしいのは 201）", rec.Code)
	}
	if got := rec.Header().Get("Content-Type"); got != "application/json" {
		t.Errorf("Content-Type = %q（ほしいのは application/json）", got)
	}
	var body map[string]int
	if err := json.NewDecoder(rec.Body).Decode(&body); err != nil || body["n"] != 3 {
		t.Errorf("中身 = %v, %v", body, err)
	}
}

// エラーの返事も同じく JSON と名乗る
func TestWriteErrorIsJSON(t *testing.T) {
	rec := httptest.NewRecorder()
	writeError(rec, httptest.NewRequest(http.MethodGet, "/api/feedback", nil), model.ErrTooMany)
	if rec.Code != http.StatusTooManyRequests {
		t.Errorf("状態 = %d（ほしいのは 429）", rec.Code)
	}
	if got := rec.Header().Get("Content-Type"); got != "application/json" {
		t.Errorf("Content-Type = %q（ほしいのは application/json）", got)
	}
	if got := strings.TrimSpace(rec.Body.String()); got != `{"error":"too_many"}` {
		t.Errorf("中身 = %s", got)
	}
}

// 書く途中で失敗したら、だまらずログに残す（#248）
type brokenWriter struct{ h http.Header }

func (b *brokenWriter) Header() http.Header       { return b.h }
func (b *brokenWriter) WriteHeader(int)           {}
func (b *brokenWriter) Write([]byte) (int, error) { return 0, errors.New("切れた") }

func TestWriteJSONLogsWriteFailure(t *testing.T) {
	var buf bytes.Buffer
	log.SetOutput(&buf)
	defer log.SetOutput(os.Stderr)
	WriteJSON(&brokenWriter{h: http.Header{}}, http.StatusOK, map[string]bool{"ok": true})
	if !strings.Contains(buf.String(), "返事を書けなかった") {
		t.Errorf("ログに残っていない: %q", buf.String())
	}
}

// DB が上限（apiTimeout）をすぎて打ち切られたら "timeout" を返し、ログに残す（#313）
func TestWriteErrorTimeout(t *testing.T) {
	var buf bytes.Buffer
	log.SetOutput(&buf)
	defer log.SetOutput(os.Stderr)
	ctx, cancel := context.WithTimeout(context.Background(), 0)
	defer cancel()
	<-ctx.Done()
	rec := httptest.NewRecorder()
	r := httptest.NewRequest(http.MethodGet, "/api/slime", nil).WithContext(ctx)
	writeError(rec, r, fmt.Errorf("pq: canceling statement: %w", ctx.Err()))
	if rec.Code != http.StatusServiceUnavailable || !strings.Contains(rec.Body.String(), `"timeout"`) {
		t.Errorf("状態 = %d, 中身 = %s（ほしいのは 503 と timeout）", rec.Code, rec.Body.String())
	}
	if !strings.Contains(buf.String(), "時間内に終わらず") {
		t.Errorf("ログに残っていない: %q", buf.String())
	}
}

// 送った人が画面を閉じて取り消されたときは、ログに残さない（#313）。
// DB のドライバーが context.Canceled でないエラーを返しても、リクエストの context で見分ける
func TestWriteErrorCanceledNoLog(t *testing.T) {
	var buf bytes.Buffer
	log.SetOutput(&buf)
	defer log.SetOutput(os.Stderr)
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	rec := httptest.NewRecorder()
	r := httptest.NewRequest(http.MethodGet, "/api/slime", nil).WithContext(ctx)
	writeError(rec, r, errors.New("pq: canceling statement due to user request"))
	if !strings.Contains(rec.Body.String(), `"canceled"`) {
		t.Errorf("中身 = %s（ほしいのは canceled）", rec.Body.String())
	}
	if buf.Len() != 0 {
		t.Errorf("取り消しなのにログに残った: %q", buf.String())
	}
}
