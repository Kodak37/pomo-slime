package main

import (
	"context"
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
	t.Setenv("SUPABASE_URL", "https://abc.supabase.co")
	h := securityHeaders(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusOK)
	}))
	for _, p := range []string{"/", "/api/version"} {
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, p, nil))
		want := map[string]string{
			"X-Content-Type-Options":  "nosniff",
			"X-Frame-Options":         "DENY",
			"Content-Security-Policy": contentSecurityPolicy("https://abc.supabase.co"),
			"Referrer-Policy":         "strict-origin-when-cross-origin",
		}
		for k, v := range want {
			if got := rec.Header().Get(k); got != v {
				t.Errorf("%s の %s = %q（ほしいのは %q）", p, k, got, v)
			}
		}
	}
}

// CSP で読み込んでよい場所が決まっている。Supabase の場所は SUPABASE_URL から足す（#273）
func TestContentSecurityPolicy(t *testing.T) {
	got := contentSecurityPolicy("https://abc.supabase.co/")
	for _, want := range []string{
		"default-src 'self'",
		"script-src 'self'",
		"style-src 'self' https://fonts.googleapis.com",
		"font-src 'self' https://fonts.gstatic.com",
		"img-src 'self'",
		"connect-src 'self' https://abc.supabase.co wss://abc.supabase.co",
		"frame-ancestors 'none'",
		"base-uri 'self'",
		"object-src 'none'",
		"form-action 'self'",
	} {
		if !strings.Contains(got, want) {
			t.Errorf("CSP に %q がない: %q", want, got)
		}
	}
	// スクリプトを HTML の中に書く・文字から作る、は許さない
	for _, bad := range []string{"'unsafe-inline'", "'unsafe-eval'", "*;", " * "} {
		if strings.Contains(got, bad) {
			t.Errorf("CSP に %q が入っている: %q", bad, got)
		}
	}
	// 決まりは「; 」でつながり、同じ決まりが2回出ない（2回目はブラウザに無視される）
	seen := map[string]bool{}
	for _, d := range strings.Split(got, "; ") {
		name := strings.Fields(d)[0]
		if seen[name] {
			t.Errorf("%s が2回ある: %q", name, got)
		}
		seen[name] = true
	}

	// Supabase の場所が空・読めないときは、自分のサイトとだけ通信する
	for _, in := range []string{"", "not a url", "ftp://x.example"} {
		if c := contentSecurityPolicy(in); !strings.Contains(c, "connect-src 'self';") {
			t.Errorf("SUPABASE_URL=%q のとき connect-src が自分だけになっていない: %q", in, c)
		}
	}
	// 手元（http）のときは ws も
	if c := contentSecurityPolicy("http://localhost:54321"); !strings.Contains(c, "connect-src 'self' http://localhost:54321 ws://localhost:54321;") {
		t.Errorf("手元の Supabase が connect-src にない: %q", c)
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

// /api/ のリクエストには時間の上限がつく。読むだけなら送った人の取り消しが伝わり、
// 書くときは伝わらない（電波が切れても世話やごほうびを最後まで記録する）（#313）
func TestAPIDeadline(t *testing.T) {
	type seen struct {
		hasDeadline bool
		left        time.Duration
		canceled    bool
	}
	var got seen
	h := apiDeadline(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		d, ok := r.Context().Deadline()
		got = seen{hasDeadline: ok, left: time.Until(d), canceled: r.Context().Err() != nil}
	}))
	run := func(method, path string) seen {
		ctx, cancel := context.WithCancel(context.Background())
		cancel() // 送った人が画面を閉じた
		got = seen{}
		h.ServeHTTP(httptest.NewRecorder(), httptest.NewRequest(method, path, nil).WithContext(ctx))
		return got
	}

	if s := run(http.MethodGet, "/api/slime"); !s.hasDeadline || s.left > apiTimeout || !s.canceled {
		t.Errorf("GET /api/: %+v（上限つきで、取り消しが伝わってほしい）", s)
	}
	if s := run(http.MethodPost, "/api/pomodoro/done"); !s.hasDeadline || s.left > apiTimeout || s.canceled {
		t.Errorf("POST /api/: %+v（上限つきで、取り消しは伝わらないでほしい）", s)
	}
	if s := run(http.MethodGet, "/"); s.hasDeadline {
		t.Errorf("/ にも上限がついた: %+v（画面のファイルにはつけない）", s)
	}
	if apiTimeout != 10*time.Second {
		t.Errorf("上限は10秒のはず: %v", apiTimeout)
	}
}
