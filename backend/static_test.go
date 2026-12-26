package main

import (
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
}
