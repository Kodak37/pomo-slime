package main

import (
	"encoding/json"
	"github.com/go-chi/chi/v5"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestSPAHandler(t *testing.T) {
	dist := t.TempDir()
	if err := os.MkdirAll(filepath.Join(dist, "assets"), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(dist, "index.html"), []byte("<html>top</html>"), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(dist, "assets", "SlimeBook-NEW.js"), []byte("export{}"), 0o644); err != nil {
		t.Fatal(err)
	}
	h := spaHandler(dist)
	get := func(p string) *httptest.ResponseRecorder {
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, p, nil))
		return rec
	}

	// 通知用の Service Worker がまだないときは 404（HTML を Service Worker として読ませない、#350）
	if rec := get("/sw.js"); rec.Code != http.StatusNotFound {
		t.Fatalf("sw.js がないときは404のはず: %d %q", rec.Code, rec.Body.String())
	}
	if err := os.WriteFile(filepath.Join(dist, "sw.js"), []byte("self.addEventListener('install',()=>{})"), 0o644); err != nil {
		t.Fatal(err)
	}
	// あるときはキャッシュさせずに JavaScript として返す（新しい版がすぐ使われるように）
	if rec := get("/sw.js"); rec.Code != http.StatusOK || rec.Header().Get("Cache-Control") != "no-cache" || !strings.Contains(rec.Header().Get("Content-Type"), "javascript") {
		t.Fatalf("sw.js はキャッシュなしの JavaScript で返すはず: %d %q %q", rec.Code, rec.Header().Get("Cache-Control"), rec.Header().Get("Content-Type"))
	}

	// 前の版のファイル（もうない）には 404。HTML を返すと画面全体が消える（#150）
	if rec := get("/assets/SlimeBook-OLD.js"); rec.Code != http.StatusNotFound {
		t.Fatalf("古いファイルは404のはず: %d %q", rec.Code, rec.Body.String())
	}
	// 今の版のファイルは返す。長くキャッシュしてよい
	rec := get("/assets/SlimeBook-NEW.js")
	if rec.Code != http.StatusOK || !strings.Contains(rec.Header().Get("Cache-Control"), "immutable") {
		t.Fatalf("今のファイルは返すはず: %d %q", rec.Code, rec.Header().Get("Cache-Control"))
	}
	// 画面のパスには index.html。キャッシュさせない
	for _, p := range []string{"/", "/settings"} {
		rec := get(p)
		if rec.Code != http.StatusOK || !strings.Contains(rec.Body.String(), "top") || rec.Header().Get("Cache-Control") != "no-cache" {
			t.Fatalf("%s は index.html をキャッシュなしで返すはず: %d %q %q", p, rec.Code, rec.Body.String(), rec.Header().Get("Cache-Control"))
		}
	}
	if rec := get("/index.html"); rec.Header().Get("Cache-Control") != "no-cache" {
		t.Fatalf("/index.html はキャッシュさせないはず: %q", rec.Header().Get("Cache-Control"))
	}

	// 名前に中身の印がないファイル（スライムの絵・アイコンなど）は1日キャッシュ。immutable にはしない（#356）
	for _, name := range []string{"slime/idle.gif", "slime/sprites/a.png", "app/icon-192.png", "app/favicon-32.png", "og.png", "manifest.webmanifest"} {
		if err := os.MkdirAll(filepath.Join(dist, filepath.Dir(name)), 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(filepath.Join(dist, name), []byte("x"), 0o644); err != nil {
			t.Fatal(err)
		}
		rec := get("/" + name)
		if rec.Code != http.StatusOK || rec.Header().Get("Cache-Control") != "public, max-age=86400" {
			t.Fatalf("/%s は1日キャッシュのはず: %d %q", name, rec.Code, rec.Header().Get("Cache-Control"))
		}
	}
	// robots.txt は文字のファイルとして返す。ないと index.html（HTML）が返り、検索エンジンが読めない（#359）
	if err := os.WriteFile(filepath.Join(dist, "robots.txt"), []byte("User-agent: *\nDisallow: /api/\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	if rec := get("/robots.txt"); rec.Code != http.StatusOK || !strings.HasPrefix(rec.Header().Get("Content-Type"), "text/plain") || !strings.Contains(rec.Body.String(), "User-agent") {
		t.Fatalf("/robots.txt は text/plain で返すはず: %d %q %q", rec.Code, rec.Header().Get("Content-Type"), rec.Body.String())
	}

	// 拡張子のあるパスでファイルがないときは 404。index.html（HTML）を 200 で返さない（#330）
	for _, p := range []string{"/slime/none.gif", "/none.webmanifest", "/app/none.png"} {
		if rec := get(p); rec.Code != http.StatusNotFound {
			t.Fatalf("%s はファイルがないので404のはず: %d %q", p, rec.Code, rec.Body.String())
		}
	}
}

// /api/ の下で道がないときは JSON の 404、メソッドが合わないときは JSON の 405（#330）。
// 画面のファイルを配る /* が index.html を 200 で返さないことも確かめる
func TestAPIFallback(t *testing.T) {
	dist := t.TempDir()
	if err := os.WriteFile(filepath.Join(dist, "index.html"), []byte("<html>top</html>"), 0o644); err != nil {
		t.Fatal(err)
	}
	try := t.TempDir()
	if err := os.WriteFile(filepath.Join(try, "index.html"), []byte("<html>try</html>"), 0o644); err != nil {
		t.Fatal(err)
	}
	ok := func(w http.ResponseWriter, r *http.Request) { w.WriteHeader(http.StatusOK) }
	// main.go と同じ並び: API の道 → mountAPIFallback → mountStatic
	r := chi.NewRouter()
	r.Get("/api/config", ok)
	r.Group(func(r chi.Router) {
		r.Get("/api/slime", ok)
		r.Put("/api/slime/name", ok)
		r.Post("/api/admin/feedback/{id}/done", ok)
		r.Get("/api/look", ok)
		r.Put("/api/look", ok)
	})
	mountAPIFallback(r)
	mountStatic(r, dist, try)
	do := func(method, p string) *httptest.ResponseRecorder {
		rec := httptest.NewRecorder()
		r.ServeHTTP(rec, httptest.NewRequest(method, p, nil))
		return rec
	}

	cases := []struct {
		method, path string
		status       int
		code, allow  string
	}{
		{http.MethodGet, "/api/nope", http.StatusNotFound, "not_found", ""},
		{http.MethodPost, "/api/nope", http.StatusNotFound, "not_found", ""},
		{http.MethodGet, "/api/slime/none", http.StatusNotFound, "not_found", ""},
		{http.MethodGet, "/api", http.StatusNotFound, "not_found", ""},
		{http.MethodDelete, "/api/slime", http.StatusMethodNotAllowed, "method_not_allowed", "GET"},
		{http.MethodPost, "/api/look", http.StatusMethodNotAllowed, "method_not_allowed", "GET, PUT"},
		{http.MethodGet, "/api/admin/feedback/3/done", http.StatusMethodNotAllowed, "method_not_allowed", "POST"},
	}
	for _, c := range cases {
		rec := do(c.method, c.path)
		if rec.Code != c.status {
			t.Errorf("%s %s の状態 = %d（ほしいのは %d）: %q", c.method, c.path, rec.Code, c.status, rec.Body.String())
			continue
		}
		if got := rec.Header().Get("Content-Type"); got != "application/json" {
			t.Errorf("%s %s の Content-Type = %q（ほしいのは application/json）", c.method, c.path, got)
		}
		var body map[string]string
		if err := json.NewDecoder(rec.Body).Decode(&body); err != nil || body["error"] != c.code {
			t.Errorf("%s %s の中身 = %v %v（ほしいのは error=%q）", c.method, c.path, body, err, c.code)
		}
		if got := rec.Header().Get("Allow"); got != c.allow {
			t.Errorf("%s %s の Allow = %q（ほしいのは %q）", c.method, c.path, got, c.allow)
		}
	}

	// ある道はそのまま。画面（/・/settings・/try/）も今までどおり開く
	if rec := do(http.MethodGet, "/api/slime"); rec.Code != http.StatusOK {
		t.Fatalf("GET /api/slime は道があるので200のはず: %d", rec.Code)
	}
	for p, want := range map[string]string{"/": "top", "/settings": "top", "/try/": "try"} {
		if rec := do(http.MethodGet, p); rec.Code != http.StatusOK || !strings.Contains(rec.Body.String(), want) {
			t.Fatalf("%s は %q を返すはず: %d %q", p, want, rec.Code, rec.Body.String())
		}
	}
}

func TestMountStaticTry(t *testing.T) {
	write := func(dir, name, body string) {
		if err := os.MkdirAll(filepath.Join(dir, filepath.Dir(name)), 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(filepath.Join(dir, name), []byte(body), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	dist, try := t.TempDir(), t.TempDir()
	write(dist, "index.html", "main")
	write(try, "index.html", "try")
	write(try, "assets/a.js", "tryjs")
	r := chi.NewRouter()
	mountStatic(r, dist, try)
	get := func(p string) *httptest.ResponseRecorder {
		rec := httptest.NewRecorder()
		r.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, p, nil))
		return rec
	}
	if rec := get("/try"); rec.Code != http.StatusMovedPermanently || rec.Header().Get("Location") != "/try/" {
		t.Fatalf("/try は /try/ へ: %d %q", rec.Code, rec.Header().Get("Location"))
	}
	for p, want := range map[string]string{"/try/": "try", "/try/assets/a.js": "tryjs", "/": "main", "/settings": "main"} {
		rec := get(p)
		if rec.Code != http.StatusOK || !strings.Contains(rec.Body.String(), want) {
			t.Fatalf("%s は %q を返すはず: %d %q", p, want, rec.Code, rec.Body.String())
		}
		// ためし用ページだけ「検索に出さない」印が付く。本物のページには付けない（#359）
		got := rec.Header().Get("X-Robots-Tag")
		if strings.HasPrefix(p, "/try/") && got != "noindex" {
			t.Fatalf("%s には X-Robots-Tag: noindex が付くはず: %q", p, got)
		}
		if !strings.HasPrefix(p, "/try/") && got != "" {
			t.Fatalf("%s には X-Robots-Tag を付けないはず: %q", p, got)
		}
	}
}
