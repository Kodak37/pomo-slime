package main

import (
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

// 全部の返事に守りのヘッダーが付く（#226）
func TestSecurityHeaders(t *testing.T) {
	h := securityHeaders(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusOK)
	}))
	for _, p := range []string{"/", "/api/version"} {
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, p, nil))
		want := map[string]string{
			"X-Content-Type-Options":  "nosniff",
			"X-Frame-Options":         "DENY",
			"Content-Security-Policy": "frame-ancestors 'none'",
			"Referrer-Policy":         "strict-origin-when-cross-origin",
		}
		for k, v := range want {
			if got := rec.Header().Get(k); got != v {
				t.Errorf("%s の %s = %q（ほしいのは %q）", p, k, got, v)
			}
		}
	}
}

// /api/ に 16KB をこえる中身を送ると断られる。16KB までは通る（#226）
func TestLimitAPIBody(t *testing.T) {
	decode := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var body map[string]string
		if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
			w.WriteHeader(http.StatusBadRequest)
			return
		}
		w.WriteHeader(http.StatusOK)
	})
	h := limitAPIBody(decode)
	jsonOf := func(n int) string { return `{"name":"` + strings.Repeat("a", n) + `"}` }

	send := func(path, body string, hideLength bool) int {
		req := httptest.NewRequest(http.MethodPut, path, strings.NewReader(body))
		if hideLength {
			// 長さを先に言わない送り方（chunked）。読む途中で止まる
			req.ContentLength = -1
			req.Body = io.NopCloser(strings.NewReader(body))
		}
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, req)
		return rec.Code
	}

	if c := send("/api/slime/name", jsonOf(100), false); c != http.StatusOK {
		t.Fatalf("小さい中身は通るはず: %d", c)
	}
	if c := send("/api/slime/name", jsonOf(maxAPIBodyBytes-20), false); c != http.StatusOK {
		t.Fatalf("16KB ちょうど手前は通るはず: %d", c)
	}
	if c := send("/api/slime/name", jsonOf(maxAPIBodyBytes), false); c != http.StatusRequestEntityTooLarge {
		t.Fatalf("16KB をこえたら 413 のはず: %d", c)
	}
	if c := send("/api/room", jsonOf(maxAPIBodyBytes*4), true); c != http.StatusBadRequest {
		t.Fatalf("長さを言わずに大きく送ったら途中で止まって 400 のはず: %d", c)
	}
	// /api/ の外（画面のファイル）は対象外
	if c := send("/index.html", jsonOf(maxAPIBodyBytes), false); c != http.StatusOK {
		t.Fatalf("/api/ の外は上限をかけない: %d", c)
	}
}

// サーバーに待ち時間の上限が入っている（#226）
func TestNewServerTimeouts(t *testing.T) {
	srv := newServer(":0", http.NewServeMux())
	for name, d := range map[string]time.Duration{
		"ReadHeaderTimeout": srv.ReadHeaderTimeout,
		"ReadTimeout":       srv.ReadTimeout,
		"WriteTimeout":      srv.WriteTimeout,
		"IdleTimeout":       srv.IdleTimeout,
	} {
		if d <= 0 {
			t.Errorf("%s が入っていない", name)
		}
	}
}
