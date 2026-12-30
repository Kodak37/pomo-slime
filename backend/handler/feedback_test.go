package handler

import (
	"context"
	"database/sql"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/go-chi/chi/v5"
)

const testAdminEmail = "admin@example.com"

// doneRequest は管理者として POST /api/admin/feedback/{id}/done を送り、返事を返す
func doneRequest(t *testing.T, id, body string) *httptest.ResponseRecorder {
	t.Helper()
	t.Setenv("ADMIN_EMAILS", testAdminEmail)
	r := chi.NewRouter()
	r.Post("/api/admin/feedback/{id}/done", SetFeedbackDone)
	req := httptest.NewRequest(http.MethodPost, "/api/admin/feedback/"+id+"/done", strings.NewReader(body))
	ctx := context.WithValue(req.Context(), emailKey, testAdminEmail)
	ctx = context.WithValue(ctx, emailVerifiedKey, true)
	rec := httptest.NewRecorder()
	r.ServeHTTP(rec, req.WithContext(ctx))
	return rec
}

// 「対応した」の印: done を書いていない・null・JSON でないものは、DB に届く前に 400 invalid_input で断る（#338）。
// 前は done を bool で読んでいたので、{} が false と同じになり、印が黙って外れていた
func TestSetFeedbackDoneNeedsDone(t *testing.T) {
	for _, body := range []string{`{}`, `{"done":null}`, `{"Done2":true}`, `not json`, ``} {
		rec := doneRequest(t, "1", body)
		if rec.Code != http.StatusBadRequest || !strings.Contains(rec.Body.String(), `"invalid_input"`) {
			t.Errorf("%q → %d %s（ほしいのは 400 invalid_input）", body, rec.Code, rec.Body.String())
		}
	}
}

// 無い番号: model.SetFeedbackDone は sql.ErrNoRows を返す（model/feedback_test.go で確かめる）。
// それが 404 not_found になることをここで見る（#338。前は 400 invalid_input だった）。
// DB を使うテストは model に置く（パッケージごとに同時に動くので、ここで db.Init すると新しい DB で表作りがぶつかる）
func TestSetFeedbackDoneMissingIs404(t *testing.T) {
	rec := httptest.NewRecorder()
	writeError(rec, httptest.NewRequest(http.MethodPost, "/api/admin/feedback/1/done", nil), sql.ErrNoRows)
	if rec.Code != http.StatusNotFound || !strings.Contains(rec.Body.String(), `"not_found"`) {
		t.Errorf("無い番号 → %d %s（ほしいのは 404 not_found）", rec.Code, rec.Body.String())
	}
}
