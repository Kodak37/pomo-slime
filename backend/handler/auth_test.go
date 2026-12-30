package handler

import (
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"encoding/base64"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/golang-jwt/jwt/v5"
)

// ログイン（JWT の検証）が依存ライブラリを上げても壊れていないかを確かめる（#224）。
// Supabase と同じ形の JWKS を手元のサーバーで出し、InitAuth から本物と同じ道すじで読み込む。
func TestAuthMiddleware(t *testing.T) {
	key, err := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	other, err := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	const kid = "test-key"

	b64 := func(b []byte) string { return base64.RawURLEncoding.EncodeToString(b) }
	pub, err := key.PublicKey.Bytes() // 0x04 || X || Y
	if err != nil {
		t.Fatal(err)
	}
	jwksJSON, _ := json.Marshal(map[string]any{
		"keys": []map[string]string{{
			"kty": "EC", "crv": "P-256", "alg": "ES256", "use": "sig", "kid": kid,
			"x": b64(pub[1:33]), "y": b64(pub[33:65]),
		}},
	})
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/auth/v1/.well-known/jwks.json" {
			http.NotFound(w, r)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		w.Write(jwksJSON)
	}))
	defer srv.Close()

	t.Setenv("SUPABASE_URL", srv.URL)
	if err := InitAuth(); err != nil {
		t.Fatalf("InitAuth: %v", err)
	}

	sign := func(k *ecdsa.PrivateKey, claims jwt.MapClaims) string {
		tok := jwt.NewWithClaims(jwt.SigningMethodES256, claims)
		tok.Header["kid"] = kid
		s, err := tok.SignedString(k)
		if err != nil {
			t.Fatal(err)
		}
		return s
	}
	future := time.Now().Add(time.Hour).Unix()
	past := time.Now().Add(-time.Hour).Unix()

	var gotUser, gotEmail string
	h := AuthMiddleware(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		gotUser, gotEmail = GetUserID(r), GetEmail(r)
		w.WriteHeader(http.StatusOK)
	}))

	cases := []struct {
		name   string
		header string
		want   int
	}{
		{"正しいトークン", "Bearer " + sign(key, jwt.MapClaims{"sub": "user-1", "email": "a@example.com", "exp": future}), http.StatusOK},
		{"トークンなし", "", http.StatusUnauthorized},
		{"別の鍵で署名", "Bearer " + sign(other, jwt.MapClaims{"sub": "user-1", "exp": future}), http.StatusUnauthorized},
		{"期限切れ", "Bearer " + sign(key, jwt.MapClaims{"sub": "user-1", "exp": past}), http.StatusUnauthorized},
		{"sub なし", "Bearer " + sign(key, jwt.MapClaims{"exp": future}), http.StatusUnauthorized},
		{"こわれた文字列", "Bearer not-a-jwt", http.StatusUnauthorized},
		// 期限（exp）がないトークンは、正しく署名されていても断る（#337）
		{"期限なし", "Bearer " + sign(key, jwt.MapClaims{"sub": "user-1", "email": "a@example.com"}), http.StatusUnauthorized},
		// 「Bearer 」を付けずにトークンだけ送ってきたら断る（#337）
		{"Bearer なし", sign(key, jwt.MapClaims{"sub": "user-1", "email": "a@example.com", "exp": future}), http.StatusUnauthorized},
		{"Bearer だけ", "Bearer ", http.StatusUnauthorized},
		{"ちがう方式（Basic）", "Basic dXNlcjpwYXNz", http.StatusUnauthorized},
		// 方式の名前は大文字小文字を区別しない（RFC 9110）。小文字の bearer でも通す
		{"小文字の bearer", "bearer " + sign(key, jwt.MapClaims{"sub": "user-1", "email": "a@example.com", "exp": future}), http.StatusOK},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			gotUser, gotEmail = "", ""
			req := httptest.NewRequest(http.MethodGet, "/api/me", nil)
			if c.header != "" {
				req.Header.Set("Authorization", c.header)
			}
			rec := httptest.NewRecorder()
			h.ServeHTTP(rec, req)
			if rec.Code != c.want {
				t.Fatalf("status = %d, want %d", rec.Code, c.want)
			}
			// 断るときも JSON で {"error":"unauthorized"} を返す（#248）
			if c.want == http.StatusUnauthorized {
				if ct := rec.Header().Get("Content-Type"); ct != "application/json" {
					t.Fatalf("Content-Type = %q（ほしいのは application/json）", ct)
				}
				if body := strings.TrimSpace(rec.Body.String()); body != `{"error":"unauthorized"}` {
					t.Fatalf("中身 = %s", body)
				}
			}
			if c.want == http.StatusOK && (gotUser != "user-1" || gotEmail != "a@example.com") {
				t.Fatalf("user = %q, email = %q", gotUser, gotEmail)
			}
		})
	}

	// 本物と同じ道すじ（署名つきトークン → AuthMiddleware → isAdmin）で、管理者の判定を確かめる（#262）
	t.Run("管理者の判定", func(t *testing.T) {
		t.Setenv("ADMIN_EMAILS", "Admin@Example.com, other@example.com")
		var admin bool
		ah := AuthMiddleware(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			admin = isAdmin(r)
			w.WriteHeader(http.StatusOK)
		}))
		tok := func(email string, app, meta map[string]any) string {
			c := jwt.MapClaims{"sub": "user-1", "email": email, "exp": future}
			if app != nil {
				c["app_metadata"] = app
			}
			if meta != nil {
				c["user_metadata"] = meta
			}
			return sign(key, c)
		}
		google := map[string]any{"provider": "google", "providers": []string{"google"}}
		verified := map[string]any{"email_verified": true}
		admins := []struct {
			name  string
			token string
			want  bool
		}{
			{"Google でログインした管理者（いつもの Kodak）", tok("admin@example.com", google, verified), true},
			{"GitHub でログインした管理者", tok("admin@example.com", map[string]any{"provider": "github", "providers": []string{"github"}}, verified), true},
			{"あとから Google もつないだ人", tok("admin@example.com", map[string]any{"provider": "email", "providers": []string{"email", "google"}}, verified), true},
			{"providers が無く provider だけ", tok("admin@example.com", map[string]any{"provider": "github"}, verified), true},
			{"管理者でないメール", tok("someone@example.com", google, verified), false},
			{"メールとパスワードで登録（自分で email_verified を true に書いても）", tok("admin@example.com", map[string]any{"provider": "email", "providers": []string{"email"}}, verified), false},
			{"Google でも email_verified が false", tok("admin@example.com", google, map[string]any{"email_verified": false}), false},
			{"app_metadata が無い", tok("admin@example.com", nil, verified), false},
		}
		for _, c := range admins {
			t.Run(c.name, func(t *testing.T) {
				admin = false
				req := httptest.NewRequest(http.MethodGet, "/api/admin/feedback", nil)
				req.Header.Set("Authorization", "Bearer "+c.token)
				rec := httptest.NewRecorder()
				ah.ServeHTTP(rec, req)
				if rec.Code != http.StatusOK {
					t.Fatalf("status = %d", rec.Code)
				}
				if admin != c.want {
					t.Fatalf("管理者 = %v, want %v", admin, c.want)
				}
			})
		}
	})
}
