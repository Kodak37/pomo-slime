package main

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"
)

// 認証のいらない /api/version・/api/config も種類を JSON と名乗る（#248）
func TestPublicAPIsAreJSON(t *testing.T) {
	t.Setenv("RENDER_GIT_COMMIT", "abc123")
	for path, h := range map[string]http.HandlerFunc{
		"/api/version": versionHandler,
		"/api/config":  configHandler,
	} {
		rec := httptest.NewRecorder()
		h(rec, httptest.NewRequest(http.MethodGet, path, nil))
		if rec.Code != http.StatusOK {
			t.Errorf("%s の状態 = %d", path, rec.Code)
		}
		if got := rec.Header().Get("Content-Type"); got != "application/json" {
			t.Errorf("%s の Content-Type = %q（ほしいのは application/json）", path, got)
		}
		var body map[string]string
		if err := json.NewDecoder(rec.Body).Decode(&body); err != nil {
			t.Errorf("%s の中身が JSON でない: %v", path, err)
		}
		if path == "/api/version" && body["commit"] != "abc123" {
			t.Errorf("commit = %q", body["commit"])
		}
	}
}
