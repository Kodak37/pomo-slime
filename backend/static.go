package main

import (
	"github.com/go-chi/chi/v5"
	"net/http"
	"os"
	"path"
	"path/filepath"
	"strings"

	"pomodoro-slime/handler"
)

// swPath は通知用の Service Worker の場所（frontend/public/sw.js、#350）
const swPath = "/sw.js"

// publicFileCache は名前に中身の印がないファイル（frontend/public の絵・アイコンなど）のキャッシュの指定（#356）
const publicFileCache = "public, max-age=86400"

// spaHandler はフロントエンドのビルド結果を配信する。
//   - ないパスには index.html を返す（画面の行き先はフロント側で決めるため）
//   - ただし /assets/ の下でないファイルには 404 を返す（#150）。
//     新しい版を出すと /assets/ のファイル名が変わる。前の版を開いたままのタブが古いファイルを取りに来たとき、
//     index.html（HTML）を返すと、ブラウザは JavaScript として読めずに画面全体が消えていた
//   - 拡張子のあるパス（/slime/none.gif・/none.webmanifest など）は、ファイルがなければ 404（#330）。
//     画面の行き先（/settings など）には拡張子がないので、拡張子があるのはファイルを取りに来たとき。
//     HTML を 200 で返すと、絵やアイコンが配られていなくても本番確認が通ってしまっていた
//   - index.html はキャッシュさせない（毎回、今の版のファイル名を知るため）。/assets/ は名前が中身で変わるので長くキャッシュしてよい
//   - /sw.js（通知用の Service Worker、#350）もキャッシュさせない（新しい版がすぐ使われるように）。
//     ないときは index.html ではなく 404 を返す（HTML を Service Worker として読ませない）
//   - それ以外のファイル（/slime/ のスライムの絵、/app/ のアイコン、og.png・manifest.webmanifest など）は
//     1日キャッシュさせる（#356）。指定がないとブラウザの勝手な判断になり、開くたびに約1.9MBの絵を取り直すことがある。
//     名前に中身の印がないので immutable にはしない（絵を変えたら1日以内に届く）
//   - 圧縮（br・gzip）はサーバーではしない。本番は Render の手前（Cloudflare）が文字のファイルを brotli で圧縮して送っている（#356 で確かめた）
//   - URL のパスは path（いつも / 区切り）で整え、ファイルの場所にするところだけ filepath を使う（#336）。
//     filepath.Clean だと Windows では /assets/… が \assets\… になり、/assets/ の判定が効かなかった
func spaHandler(dist string) http.Handler {
	fileServer := http.FileServer(http.Dir(dist))
	index := filepath.Join(dist, "index.html")
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		clean := path.Clean("/" + r.URL.Path)
		file := filepath.Join(dist, filepath.FromSlash(clean))
		info, err := os.Stat(file)
		if err != nil || info.IsDir() && clean != "/" {
			if strings.HasPrefix(clean, "/assets/") || clean == swPath || path.Ext(clean) != "" {
				http.NotFound(w, r)
				return
			}
			w.Header().Set("Cache-Control", "no-cache")
			http.ServeFile(w, r, index)
			return
		}
		if clean == "/" || clean == "/index.html" || clean == swPath {
			w.Header().Set("Cache-Control", "no-cache")
		} else if strings.HasPrefix(clean, "/assets/") {
			w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
		} else {
			w.Header().Set("Cache-Control", publicFileCache)
		}
		fileServer.ServeHTTP(w, r)
	})
}

// apiFallbackPatterns は /api/ の下で、ほかのどの道にも当てはまらないリクエストを受ける道（#330）。
// /api（終わりの / なし）も画面のファイルに落ちないように受ける
var apiFallbackPatterns = []string{"/api", "/api/*"}

// apiFallbackMethods は 405 のときに Allow で知らせるか調べるメソッド
var apiFallbackMethods = []string{http.MethodGet, http.MethodPost, http.MethodPut, http.MethodPatch, http.MethodDelete}

// mountAPIFallback は /api/ の下で道がないリクエストに JSON で答える（#330）。
// これがないと、画面のファイルを配る /*（mountStatic）が受けて index.html を 200 で返し、
// API の道の打ちまちがいが画面では「JSON が読めない」という別のエラーになっていた。
//   - 道はあるがメソッドが合わない（DELETE /api/slime など）: 405 {"error":"method_not_allowed"}。Allow に使えるメソッドを書く
//   - 道がない（/api/nope など）: 404 {"error":"not_found"}
//
// API の道をすべて足したあとに呼ぶ（router.Find で、ほかのメソッドなら当てはまるかを調べるため）
func mountAPIFallback(router chi.Router) {
	isFallback := func(p string) bool {
		for _, f := range apiFallbackPatterns {
			if p == f {
				return true
			}
		}
		return false
	}
	fallback := func(w http.ResponseWriter, r *http.Request) {
		var allowed []string
		for _, m := range apiFallbackMethods {
			if p := router.Find(chi.NewRouteContext(), m, r.URL.Path); p != "" && !isFallback(p) {
				allowed = append(allowed, m)
			}
		}
		if len(allowed) > 0 {
			w.Header().Set("Allow", strings.Join(allowed, ", "))
			handler.WriteJSON(w, http.StatusMethodNotAllowed, map[string]string{"error": "method_not_allowed"})
			return
		}
		handler.WriteJSON(w, http.StatusNotFound, map[string]string{"error": "not_found"})
	}
	for _, p := range apiFallbackPatterns {
		router.HandleFunc(p, fallback)
	}
}

// noindex は返事に「検索に出さない」印（X-Robots-Tag）を付ける（#359）。
// ためし用ページは仮のデータで動くので、本物のページと並んで検索に出ないようにする。
// HTML の <meta name="robots">（vite.config.ts）と二重にしているのは、HTML でないファイルにも効かせるため。
// robots.txt で /try/ を止めないのは、止めるとこの印が読まれなくなるから（frontend/public/robots.txt）
func noindex(h http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("X-Robots-Tag", "noindex")
		h.ServeHTTP(w, r)
	})
}

// mountStatic は画面のファイルを配る。tryDist があれば /try/ に「ためし用ページ」（#184）を置く。
// ためし用ページは仮のデータだけで動く別のビルドで、サーバーのAPIもDBも使わない
func mountStatic(r chi.Router, dist, tryDist string) {
	if _, err := os.Stat(tryDist); err == nil {
		r.Get("/try", func(w http.ResponseWriter, req *http.Request) {
			http.Redirect(w, req, "/try/", http.StatusMovedPermanently)
		})
		r.Handle("/try/*", noindex(http.StripPrefix("/try", spaHandler(tryDist))))
	}
	if _, err := os.Stat(dist); err == nil {
		r.Handle("/*", spaHandler(dist))
	}
}
