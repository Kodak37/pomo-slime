package main

import (
	"context"
	_ "embed"
	"net/http"
	"net/url"
	"os"
	"strings"
	"time"
)

// サーバーの入口の守り（#226）

// apiTimeout は、/api/ の1つのリクエストが DB を使ってよい時間の上限（#313）。
// ふだんの読み書きは1秒もかからない。一時停止から戻ったばかりの Supabase の遅さも見込んで長めにし、
// それでも返らないものだけを止める。http.Server の WriteTimeout（30秒）より短く、
// 入れ替えのときの待ち（10秒、main.go）の間に終わる長さにする
const apiTimeout = 10 * time.Second

// apiDeadline は /api/ のリクエストに時間の上限をつける（#313）。
// model の関数はこの context を DB に渡すので、上限をすぎた問い合わせは DB 側でも止まる。
//
//   - 読むだけ（GET・HEAD）: 送った人が画面を閉じたら、そこで DB への問い合わせも止める
//   - 書く（POST・PUT など）: 画面を閉じても、上限までは最後までやる。
//     集中を終えた送信の途中で電波が切れても、世話やごほうびが消えないようにするため
//     （どの書き込みも1つのトランザクションか1つの文なので、途中で止めても半端には残らないが、なかったことになる）
func apiDeadline(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if !strings.HasPrefix(r.URL.Path, "/api/") {
			next.ServeHTTP(w, r)
			return
		}
		ctx := r.Context()
		if r.Method != http.MethodGet && r.Method != http.MethodHead {
			ctx = context.WithoutCancel(ctx)
		}
		ctx, cancel := context.WithTimeout(ctx, apiTimeout)
		defer cancel()
		next.ServeHTTP(w, r.WithContext(ctx))
	})
}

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
