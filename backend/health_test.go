package main

import (
	"errors"
	"net/http"
	"testing"
)

// health は DB に届かないときも、ログインの鍵がないときも 503 を返す（#324）。
// 本番確認（deploy-check.yml）はこれが 200 かどうかで「DB とログインが動く」を確かめる
func TestHealthStatus(t *testing.T) {
	cases := []struct {
		name      string
		dbErr     error
		authReady bool
		code      int
		body      string
	}{
		{"どちらも動いている", nil, true, http.StatusOK, "ok"},
		{"ログインの鍵がない", nil, false, http.StatusServiceUnavailable, "auth_keys_missing"},
		{"DB に届かない", errors.New("x"), true, http.StatusServiceUnavailable, "db_unreachable"},
		{"どちらもだめなら DB を先に言う", errors.New("x"), false, http.StatusServiceUnavailable, "db_unreachable"},
	}
	for _, c := range cases {
		code, body := healthStatus(c.dbErr, c.authReady)
		if code != c.code || body != c.body {
			t.Errorf("%s: %d %s（ほしいのは %d %s）", c.name, code, body, c.code, c.body)
		}
	}
}
