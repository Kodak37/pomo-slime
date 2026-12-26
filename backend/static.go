package main

import (
	"net/http"
	"os"
	"path/filepath"
	"strings"
)

// spaHandler はフロントエンドのビルド結果を配信する。
//   - ないパスには index.html を返す（画面の行き先はフロント側で決めるため）
//   - ただし /assets/ の下でないファイルには 404 を返す（#150）。
//     新しい版を出すと /assets/ のファイル名が変わる。前の版を開いたままのタブが古いファイルを取りに来たとき、
//     index.html（HTML）を返すと、ブラウザは JavaScript として読めずに画面全体が消えていた
//   - index.html はキャッシュさせない（毎回、今の版のファイル名を知るため）。/assets/ は名前が中身で変わるので長くキャッシュしてよい
func spaHandler(dist string) http.Handler {
	fileServer := http.FileServer(http.Dir(dist))
	index := filepath.Join(dist, "index.html")
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		clean := filepath.Clean("/" + r.URL.Path)
		path := filepath.Join(dist, clean)
		info, err := os.Stat(path)
		if err != nil || info.IsDir() && clean != "/" {
			if strings.HasPrefix(clean, "/assets/") {
				http.NotFound(w, r)
				return
			}
			w.Header().Set("Cache-Control", "no-cache")
			http.ServeFile(w, r, index)
			return
		}
		if clean == "/" || clean == "/index.html" {
			w.Header().Set("Cache-Control", "no-cache")
		} else if strings.HasPrefix(clean, "/assets/") {
			w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
		}
		fileServer.ServeHTTP(w, r)
	})
}
