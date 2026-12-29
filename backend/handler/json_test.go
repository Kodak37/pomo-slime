package handler

import (
	"bytes"
	"encoding/json"
	"errors"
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
	writeError(rec, model.ErrTooMany)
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
