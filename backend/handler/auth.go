package handler

import (
	"context"
	"fmt"
	"net/http"
	"os"
	"strings"

	"github.com/MicahParks/keyfunc/v3"
	"github.com/golang-jwt/jwt/v5"
)

type contextKey string

const (
	userIDKey        contextKey = "userID"
	emailKey         contextKey = "email"
	emailVerifiedKey contextKey = "emailVerified"
)

var jwks keyfunc.Keyfunc

func InitAuth() error {
	url := os.Getenv("SUPABASE_URL") + "/auth/v1/.well-known/jwks.json"
	k, err := keyfunc.NewDefault([]string{url})
	if err != nil {
		return fmt.Errorf("JWKS初期化失敗: %w", err)
	}
	jwks = k
	return nil
}

func AuthMiddleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		tokenStr, ok := bearerToken(r.Header.Get("Authorization"))
		if !ok {
			writeErrorCode(w, http.StatusUnauthorized, "unauthorized")
			return
		}
		claims := jwt.MapClaims{}
		// 期限（exp）のないトークンは断る。golang-jwt は指定しないと exp を必須にしない（#337）。
		// Supabase のログインのトークンにはいつも期限が付いているので、ふつうのログインは困らない
		_, err := jwt.ParseWithClaims(tokenStr, claims, jwks.Keyfunc, jwt.WithExpirationRequired())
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
