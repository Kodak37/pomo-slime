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
	"sync/atomic"
	"testing"
	"time"

	"github.com/golang-jwt/jwt/v5"
)

// fastAuthRetry はテストのあいだだけ、鍵の取り直しの待ちを短くする
func fastAuthRetry(t *testing.T) {
	t.Helper()
	timeout, attempts, wait, retry := authHTTPTimeout, authAttempts, authAttemptWait, authRetryWait
	authHTTPTimeout, authAttempts, authAttemptWait, authRetryWait = 2*time.Second, 2, 10*time.Millisecond, 50*time.Millisecond
	t.Cleanup(func() {
		authHTTPTimeout, authAttempts, authAttemptWait, authRetryWait = timeout, attempts, wait, retry
		authGen.Add(1) // 残った取り直しの goroutine を止める
		if old := jwks.Swap(nil); old != nil {
			old.stop()
		}
	})
}

// testJWKS は Supabase と同じ形の JWKS と、その鍵で署名したトークンを作る
func testJWKS(t *testing.T) (jwksJSON []byte, token string) {
	t.Helper()
	key, err := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	pub, err := key.PublicKey.Bytes()
	if err != nil {
		t.Fatal(err)
	}
	b64 := func(b []byte) string { return base64.RawURLEncoding.EncodeToString(b) }
	jwksJSON, _ = json.Marshal(map[string]any{"keys": []map[string]string{{
		"kty": "EC", "crv": "P-256", "alg": "ES256", "use": "sig", "kid": "k1",
		"x": b64(pub[1:33]), "y": b64(pub[33:65]),
	}}})
	tok := jwt.NewWithClaims(jwt.SigningMethodES256, jwt.MapClaims{"sub": "user-1", "exp": time.Now().Add(time.Hour).Unix()})
	tok.Header["kid"] = "k1"
	token, err = tok.SignedString(key)
	if err != nil {
		t.Fatal(err)
	}
	return jwksJSON, token
}

func authStatus(token string) (int, string) {
	h := AuthMiddleware(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { w.WriteHeader(http.StatusOK) }))
	req := httptest.NewRequest(http.MethodGet, "/api/slime", nil)
	if token != "" {
		req.Header.Set("Authorization", "Bearer "+token)
	}
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	return rec.Code, strings.TrimSpace(rec.Body.String())
}

// SUPABASE_URL が空・形がおかしいときは、待っても直らないので起動しない（#324）
func TestInitAuthBadURL(t *testing.T) {
	fastAuthRetry(t)
	for _, v := range []string{"", "   ", "abc.supabase.co", "ftp://abc.supabase.co", "https://"} {
		t.Setenv("SUPABASE_URL", v)
		if err := InitAuth(); err == nil {
			t.Errorf("SUPABASE_URL=%q でエラーにならなかった", v)
		}
		if AuthReady() {
			t.Errorf("SUPABASE_URL=%q で鍵を持っていることになった", v)
		}
	}
}

// 鍵を取れないときは起動はするが、health で分かり、ログインの要る API は 503 を返す。
// 裏で取り直し、Supabase に届くようになったら直る（#324）
func TestInitAuthRecoversAfterFailure(t *testing.T) {
	fastAuthRetry(t)
	jwksJSON, token := testJWKS(t)
	var up atomic.Bool
	var hits atomic.Int64
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		hits.Add(1)
		if !up.Load() {
			http.Error(w, "down", http.StatusBadGateway)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		w.Write(jwksJSON)
	}))
	defer srv.Close()
	t.Setenv("SUPABASE_URL", srv.URL+"/") // 最後の / は取りのぞく

	if err := InitAuth(); err != nil {
		t.Fatalf("一時的に取れないだけで起動をやめた: %v", err)
	}
	if AuthReady() {
		t.Fatal("鍵を取れていないのに持っていることになった")
	}
	if n := hits.Load(); n != int64(authAttempts) {
		t.Errorf("起動のときに %d 回取りにいった（ほしいのは %d 回）", n, authAttempts)
	}
	if code, body := authStatus(token); code != http.StatusServiceUnavailable || body != `{"error":"auth_unavailable"}` {
		t.Errorf("鍵がないときの返事 = %d %s（ほしいのは 503 auth_unavailable。401 だと画面が「ログインし直して」と出す）", code, body)
	}
	if code, _ := authStatus(""); code != http.StatusUnauthorized {
		t.Errorf("トークンなしは鍵がなくても 401 のはず: %d", code)
	}

	up.Store(true)
	deadline := time.Now().Add(3 * time.Second)
	for !AuthReady() && time.Now().Before(deadline) {
		time.Sleep(20 * time.Millisecond)
	}
	if !AuthReady() {
		t.Fatal("Supabase に届くようになっても鍵を取り直さなかった")
	}
	if code, body := authStatus(token); code != http.StatusOK {
		t.Errorf("直ったあとの正しいトークン = %d %s", code, body)
	}
}

// 届いた鍵が0個（打ちまちがいで別の場所を指しているなど）も、取れなかったのと同じにする（#324）
func TestInitAuthEmptyKeys(t *testing.T) {
	fastAuthRetry(t)
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		w.Write([]byte(`{"keys":[]}`))
	}))
	defer srv.Close()
	t.Setenv("SUPABASE_URL", srv.URL)
	if err := InitAuth(); err != nil {
		t.Fatalf("InitAuth: %v", err)
	}
	if AuthReady() {
		t.Fatal("鍵が0個なのに持っていることになった")
	}
}

// 届かない場所（ポートが閉じている）でも、起動はして health で分かる（#324 の再現）
func TestInitAuthUnreachable(t *testing.T) {
	fastAuthRetry(t)
	srv := httptest.NewServer(http.NotFoundHandler())
	u := srv.URL
	srv.Close()
	t.Setenv("SUPABASE_URL", u)
	if err := InitAuth(); err != nil {
		t.Fatalf("InitAuth: %v", err)
	}
	if AuthReady() {
		t.Fatal("届かないのに鍵を持っていることになった")
	}
}
