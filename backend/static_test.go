package main

import (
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

	// ない絵には index.html をキャッシュなしで返す（1日キャッシュさせない）
	if rec := get("/slime/none.gif"); rec.Header().Get("Cache-Control") != "no-cache" {
		t.Fatalf("ないファイルの返事はキャッシュさせないはず: %q", rec.Header().Get("Cache-Control"))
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
