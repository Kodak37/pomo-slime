package handler

import (
	"context"
	"errors"
	"log"
	"net/http"
	"net/url"
	"os"
	"strings"
	"sync/atomic"
	"time"

	"github.com/MicahParks/keyfunc/v3"
	"github.com/golang-jwt/jwt/v5"
)

type contextKey string

const (
	userIDKey        contextKey = "userID"
	emailKey         contextKey = "email"
	emailVerifiedKey contextKey = "emailVerified"
)

// ログインのトークンを確かめる公開鍵（JWKS）を Supabase から取るときの決まり（#324）。
// テストで短くできるように変数にしている
var (
	// authHTTPTimeout は1回の取得の上限
	authHTTPTimeout = 10 * time.Second
	// 起動のときは authAttempts 回まで、authAttemptWait あけて取り直す（DB の ping と同じ、#310）
	authAttempts    = 3
	authAttemptWait = 2 * time.Second
	// それでも取れなかったら、起動はしたまま authRetryWait ごとに取り直しつづける
	authRetryWait = 15 * time.Second
)

// authKeys は取れた鍵。取れていないあいだは jwks が nil。
// stop は鍵の取り直し（1時間ごと）の goroutine を止める
type authKeys struct {
	kf   keyfunc.Keyfunc
	stop context.CancelFunc
}

var (
	jwks atomic.Pointer[authKeys]
	// authGen は InitAuth を呼ぶたびに増える。古い取り直しの goroutine はこれを見て止まる
	authGen atomic.Int64
)

// InitAuth はログインの鍵を Supabase から取る（#324）。
//
// 以前は keyfunc.NewDefault を使っていた。これは最初の取得に失敗してもエラーにしない設定
// （jwkset の NoErrorReturnFirstHTTPReq）なので、SUPABASE_URL を打ちまちがえても鍵が0個のまま
// 起動し、/api/health も本番確認も通って、ログインの要る API が全員 401 になっていた。
//
// いまは次のようにする。
//   - SUPABASE_URL が空・URL の形でない: 設定のまちがいで、待っても直らないのでエラーを返す（起動しない）
//   - 形は正しいが鍵が取れない: 一時的に Supabase に届かないだけかもしれないので、起動はする。
//     そのかわり /api/health が 503（auth_keys_missing）を返して本番確認で分かるようにし、
//     ログインの要る API は 503（auth_unavailable）を返す。裏で authRetryWait ごとに取り直し、
//     取れたらそのまま直る
func InitAuth() error {
	gen := authGen.Add(1)
	if old := jwks.Swap(nil); old != nil {
		old.stop()
	}

	base := strings.TrimRight(os.Getenv("SUPABASE_URL"), "/")
	if err := checkSupabaseURL(base); err != nil {
		return err
	}
	jwksURL := base + "/auth/v1/.well-known/jwks.json"
	timeout, retryWait := authHTTPTimeout, authRetryWait // 裏の goroutine にはこの値を渡す

	var err error
	for i := 1; i <= authAttempts; i++ {
		if err = loadAuthKeys(gen, jwksURL, timeout); err == nil {
			return nil
		}
		log.Printf("ログインの鍵を取れなかった（%d/%d回目）: %v", i, authAttempts, err)
		if i < authAttempts {
			time.Sleep(authAttemptWait)
		}
	}
	log.Printf("ログインの鍵を取れないまま起動する。%s ごとに取り直す（SUPABASE_URL がまちがっていないか、Supabase が止まっていないかを確かめる）", retryWait)
	go retryAuthKeys(gen, jwksURL, timeout, retryWait)
	return nil
}

// checkSupabaseURL は SUPABASE_URL が URL の形をしているかを見る
func checkSupabaseURL(base string) error {
	if base == "" {
		return errors.New("SUPABASE_URL が空（ログインの鍵を取る場所が分からない）")
	}
	u, err := url.Parse(base)
	if err != nil || (u.Scheme != "https" && u.Scheme != "http") || u.Host == "" {
		// 値そのものはログに出さない（ほかの秘密をまちがえて入れたときに残らないように）
		return errors.New("SUPABASE_URL が https://… の形になっていない")
	}
	return nil
}

// loadAuthKeys は鍵を1回取り、1つ以上取れたら使いはじめる（gen は呼んだ InitAuth の番号）
func loadAuthKeys(gen int64, jwksURL string, timeout time.Duration) error {
	// 失敗したときに、ライブラリの取り直しの goroutine を残さないように止められる ctx を使う
	ctx, cancel := context.WithCancel(context.Background())
	noErr := false
	kf, err := keyfunc.NewDefaultOverrideCtx(ctx, []string{jwksURL}, keyfunc.Override{
		HTTPTimeout:               timeout,
		NoErrorReturnFirstHTTPReq: &noErr, // 最初の取得の失敗をエラーにする
	})
	if err != nil {
		cancel()
		return err
	}
	readCtx, readCancel := context.WithTimeout(context.Background(), timeout)
	defer readCancel()
	keys, err := kf.Storage().KeyReadAll(readCtx)
	if err != nil {
		cancel()
		return err
	}
	if len(keys) == 0 {
		cancel()
		return errors.New("届いた鍵が0個")
	}
	if authGen.Load() != gen {
		// 取っているあいだに InitAuth がやり直された（テストのとき）。古い鍵は使わない
		cancel()
		return nil
	}
	// ctx はこのあとも鍵の取り直し（1時間ごと）に使うので、ここでは止めない
	jwks.Store(&authKeys{kf: kf, stop: cancel})
	return nil
}

// retryAuthKeys は鍵が取れるまで取り直しつづける。InitAuth がもう一度呼ばれたら止まる
func retryAuthKeys(gen int64, jwksURL string, timeout, wait time.Duration) {
	for n := 1; ; n++ {
		time.Sleep(wait)
		if authGen.Load() != gen {
			return
		}
		err := loadAuthKeys(gen, jwksURL, timeout)
		if err == nil {
			log.Println("ログインの鍵を取れた。ログインの要る API が使えるようになった")
			return
		}
		// 止まっているあいだログが流れすぎないように、20回に1回だけ書く
		if n%20 == 1 {
			log.Printf("ログインの鍵をまだ取れない（%d回目）: %v", n, err)
		}
	}
}

// AuthReady はログインの鍵を持っているか（/api/health が使う、#324）
func AuthReady() bool {
	return jwks.Load() != nil
}

func AuthMiddleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		tokenStr, ok := bearerToken(r.Header.Get("Authorization"))
		if !ok {
			writeErrorCode(w, http.StatusUnauthorized, "unauthorized")
			return
		}
		keys := jwks.Load()
		if keys == nil {
			// 鍵がまだ取れていない。ログインが切れたのではないので 401 にしない（#324）。
			// 401 にすると、画面が「ログインし直してください」と出してしまう
			writeErrorCode(w, http.StatusServiceUnavailable, "auth_unavailable")
			return
		}
		claims := jwt.MapClaims{}
		// 期限（exp）のないトークンは断る。golang-jwt は指定しないと exp を必須にしない（#337）。
		// Supabase のログインのトークンにはいつも期限が付いているので、ふつうのログインは困らない
		_, err := jwt.ParseWithClaims(tokenStr, claims, keys.kf.Keyfunc, jwt.WithExpirationRequired())
		if err != nil {
			writeErrorCode(w, http.StatusUnauthorized, "unauthorized")
			return
		}
		sub, _ := claims["sub"].(string)
		if sub == "" {
			writeErrorCode(w, http.StatusUnauthorized, "unauthorized")
			return
		}
		ctx := context.WithValue(r.Context(), userIDKey, sub)
		// 管理者かどうか（ADMIN_EMAILS）を決めるために、ログインのメールアドレスも持っておく（#154）
		if email, ok := claims["email"].(string); ok {
			ctx = context.WithValue(ctx, emailKey, email)
		}
		// そのメールアドレスを本人が持っていると確かめられたかも持っておく（#262）
		ctx = context.WithValue(ctx, emailVerifiedKey, emailVerifiedFromClaims(claims))
		next.ServeHTTP(w, r.WithContext(ctx))
	})
}

// bearerToken は Authorization の「Bearer トークン」からトークンを取り出す。
// 「Bearer 」が付いていない・中身が空なら ok=false（#337）。
// Bearer の字の大きさは問わない（RFC 6750 / 9110 で大文字小文字を区別しないため）
func bearerToken(header string) (token string, ok bool) {
	scheme, token, found := strings.Cut(header, " ")
	if !found || !strings.EqualFold(scheme, "Bearer") {
		return "", false
	}
	token = strings.TrimSpace(token)
	return token, token != ""
}

func GetUserID(r *http.Request) string {
	id, _ := r.Context().Value(userIDKey).(string)
	return id
}

// verifiedProviders は、メールアドレスを本人のものと確かめてから渡してくるログインのしかた。
// アプリのログイン画面にあるのはこの2つだけ
var verifiedProviders = map[string]bool{"google": true, "github": true}

// emailVerifiedFromClaims は、トークンのメールアドレスが本人のものと確かめ済みか（#262）。
//
// user_metadata（email_verified など）は、ログインした本人が supabase.auth.updateUser で
// 書きかえられるので、それだけでは信じない。本人が書きかえられない app_metadata で、
// Google か GitHub でログインした人かを見る。そのうえで user_metadata.email_verified が
// false と書かれていれば、確かめ済みとはしない。
func emailVerifiedFromClaims(claims jwt.MapClaims) bool {
	app, _ := claims["app_metadata"].(map[string]any)
	if app == nil {
		return false
	}
	viaVerified := false
	if list, ok := app["providers"].([]any); ok {
		for _, p := range list {
			if s, _ := p.(string); verifiedProviders[s] {
				viaVerified = true
			}
		}
	} else if s, _ := app["provider"].(string); verifiedProviders[s] {
		viaVerified = true
	}
	if !viaVerified {
		return false
	}
	if meta, ok := claims["user_metadata"].(map[string]any); ok {
		if v, ok := meta["email_verified"].(bool); ok && !v {
			return false
		}
	}
	return true
}

// IsEmailVerified はログインのメールアドレスが確かめ済みか（emailVerifiedFromClaims）
func IsEmailVerified(r *http.Request) bool {
	v, _ := r.Context().Value(emailVerifiedKey).(bool)
	return v
}

// GetEmail はログインのメールアドレス（トークンになければ空）
func GetEmail(r *http.Request) string {
	e, _ := r.Context().Value(emailKey).(string)
	return e
}
