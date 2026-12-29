package main

import (
	"net/http"
	"strings"
)

// サーバーの入口の守り（#226）

// maxAPIBodyBytes は /api/ が受け取る中身の大きさの上限。
// 名前・部屋・着せ替えなどの JSON は数百バイトなので、16KB あれば足りる
const maxAPIBodyBytes = 16 << 10

// securityHeaders は、すべての返事にブラウザ向けの守りのヘッダーを付ける。
//   - nosniff: 中身の種類（Content-Type）をブラウザに推測させない
//   - frame-ancestors 'none' と X-Frame-Options: DENY: ほかのサイトに枠（iframe）で埋め込ませない（重ねて押させるだましを防ぐ）
//   - Referrer-Policy: ほかのサイトへ移るとき、アドレスのうちドメインだけを渡す
//
// CSP は今回 frame-ancestors だけ。広げると Supabase や Google Fonts の読み込みを壊しやすい
func securityHeaders(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		h := w.Header()
		h.Set("X-Content-Type-Options", "nosniff")
		h.Set("X-Frame-Options", "DENY")
		h.Set("Content-Security-Policy", "frame-ancestors 'none'")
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
