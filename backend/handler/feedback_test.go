package handler

import (
	"context"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"

	"pomodoro-slime/db"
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

// 実際の DB で: 無い番号は 404 not_found、印の付いた声に {} を送っても印は外れない（#338）。
// TEST_DATABASE_URL があるときだけ動く（CI では PostgreSQL を立てて動かす）
func TestSetFeedbackDoneWithDB(t *testing.T) {
	url := os.Getenv("TEST_DATABASE_URL")
	if url == "" {
		t.Skip("TEST_DATABASE_URL が未設定なのでDBテストをスキップ")
	}
	if db.DB == nil {
		t.Setenv("DATABASE_URL", url)
		if err := db.Init(); err != nil {
			t.Fatalf("DB初期化失敗: %v", err)
		}
	}
	uid := fmt.Sprintf("test-%s-%d", t.Name(), time.Now().UnixNano())
	var id int64
	if err := db.DB.QueryRow(`INSERT INTO feedback (user_id, kind, message, done) VALUES ($1, 'bug', 'テストの声', TRUE) RETURNING id`, uid).Scan(&id); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { db.DB.Exec(`DELETE FROM feedback WHERE user_id = $1`, uid) })
	done := func() bool {
		var d bool
		if err := db.DB.QueryRow(`SELECT done FROM feedback WHERE id = $1`, id).Scan(&d); err != nil {
			t.Fatal(err)
		}
		return d
	}

	var missing int64
	if err := db.DB.QueryRow(`SELECT COALESCE(MAX(id), 0) + 1000 FROM feedback`).Scan(&missing); err != nil {
		t.Fatal(err)
	}
	if rec := doneRequest(t, fmt.Sprint(missing), `{"done":true}`); rec.Code != http.StatusNotFound || !strings.Contains(rec.Body.String(), `"not_found"`) {
		t.Errorf("無い番号 → %d %s（ほしいのは 404 not_found）", rec.Code, rec.Body.String())
	}

	if rec := doneRequest(t, fmt.Sprint(id), `{}`); rec.Code != http.StatusBadRequest {
		t.Errorf("{} → %d %s（ほしいのは 400 invalid_input）", rec.Code, rec.Body.String())
	}
	if !done() {
		t.Fatal("{} で印が外れてしまった")
	}

	// ふつうの付け外しは今までどおり 200
	if rec := doneRequest(t, fmt.Sprint(id), `{"done":false}`); rec.Code != http.StatusOK || done() {
		t.Errorf("done:false → %d %s, done=%v（ほしいのは 200 で印が外れる）", rec.Code, rec.Body.String(), done())
	}
	if rec := doneRequest(t, fmt.Sprint(id), `{"done":true}`); rec.Code != http.StatusOK || !done() {
		t.Errorf("done:true → %d %s, done=%v（ほしいのは 200 で印が付く）", rec.Code, rec.Body.String(), done())
	}
}
