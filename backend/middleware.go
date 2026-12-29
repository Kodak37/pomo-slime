package main

import (
	_ "embed"
	"net/http"
	"net/url"
	"os"
	"strings"
)

// サーバーの入口の守り（#226）

// maxAPIBodyBytes は /api/ が受け取る中身の大きさの上限。
// 名前・部屋・着せ替えなどの JSON は数百バイトなので、16KB あれば足りる
const maxAPIBodyBytes = 16 << 10

// cspBase は CSP（ページで読み込んでよい場所の決まり）のもと。1行に1つの決まり（#273）。
// e2e（.github/scripts/e2e.mjs）も同じファイルを読んで、デモに同じ決まりを付けて確かめる
//
//   - script-src 'self': スクリプトは自分のサイト（Vite のビルド）だけ。ほかのサイトのスクリプトや、HTML に書かれたスクリプトは動かない
//   - style-src / font-src: 見た目は自分のサイトと Google Fonts だけ（index.css の @import）。
//     React の style={{}} はブラウザの style を直接さわるので 'unsafe-inline' はいらない
//   - img-src: 絵は自分のサイト（/slime/ など）だけ
//   - connect-src: 通信は自分の /api/ と Supabase だけ。Supabase の場所は SUPABASE_URL から足す（contentSecurityPolicy）
//   - frame-ancestors 'none': ほかのサイトに枠（iframe）で埋め込ませない（#226）
//   - base-uri・object-src・form-action: 書きかえられやすい残りの入口を閉じる
//
// ログイン（Google・GitHub）は Supabase のページへ移るだけなので、ここでは止まらない
//
//go:embed csp.txt
var cspBase string

// contentSecurityPolicy は、cspBase の connect-src に Supabase の場所を足して1行にする。
// supabaseURL が空・読めないときは足さない（そのときはログインもできない）
func contentSecurityPolicy(supabaseURL string) string {
	extra := ""
	if u, err := url.Parse(strings.TrimSpace(supabaseURL)); err == nil && u.Host != "" && (u.Scheme == "https" || u.Scheme == "http") {
		ws := "wss"
		if u.Scheme == "http" {
			ws = "ws"
		}
		extra = " " + u.Scheme + "://" + u.Host + " " + ws + "://" + u.Host
	}
	var parts []string
	for _, line := range strings.Split(cspBase, "\n") {
		line = strings.TrimSpace(line)
		if line == "" {
			continue
		}
		if strings.HasPrefix(line, "connect-src ") {
			line += extra
		}
		parts = append(parts, line)
	}
	return strings.Join(parts, "; ")
}

// securityHeaders は、すべての返事にブラウザ向けの守りのヘッダーを付ける。
//   - nosniff: 中身の種類（Content-Type）をブラウザに推測させない
//   - CSP（上の cspBase）と X-Frame-Options: DENY: 読み込んでよい場所を決め、ほかのサイトに枠で埋め込ませない
//   - Referrer-Policy: ほかのサイトへ移るとき、アドレスのうちドメインだけを渡す
func securityHeaders(next http.Handler) http.Handler {
	csp := contentSecurityPolicy(os.Getenv("SUPABASE_URL"))
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		h := w.Header()
		h.Set("X-Content-Type-Options", "nosniff")
		h.Set("X-Frame-Options", "DENY")
		h.Set("Content-Security-Policy", csp)
		h.Set("Referrer-Policy", "strict-origin-when-cross-origin")
		next.ServeHTTP(w, r)
	})
}

// limitAPIBody は /api/ の下で受け取る中身を maxAPIBodyBytes までにする。
// 大きすぎると、宣言された長さで分かるときは 413 を返し、分からないときは読む途中で止まって各ハンドラーが 400 を返す
func limitAPIBody(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if strings.HasPrefix(r.URL.Path, "/api/") && r.Body != nil {
			if r.ContentLength > maxAPIBodyBytes {
				w.Header().Set("Content-Type", "application/json")
				w.WriteHeader(http.StatusRequestEntityTooLarge)
				_, _ = w.Write([]byte(`{"error":"body_too_large"}`))
				return
			}
			r.Body = http.MaxBytesReader(w, r.Body, maxAPIBodyBytes)
		}
		next.ServeHTTP(w, r)
	})
}
