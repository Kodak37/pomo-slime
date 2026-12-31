package handler

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/go-chi/chi/v5"
)

// 入力の誤りは 400 invalid_input（#326）。どれも DB に届く前に断るので、DB なしで確かめられる。
// 前は DB に断られて 500 internal になり、サーバーのログにも「内部エラー」と残っていた。
// User-Agent の読めないバイトは断らずに落として保存する（DB を使うので model/feedback_test.go で見る）
func TestBadInputIs400(t *testing.T) {
	r := chi.NewRouter()
	r.Post("/api/feedback", SendFeedback)
	r.Put("/api/look", SetLook)
	r.Post("/api/outfits/{id}/equip", EquipOutfit)
	r.Post("/api/pomodoro/cancel", PomodoroCancel)

	for _, c := range []struct{ method, path, body string }{
		{http.MethodPost, "/api/feedback", `{"kind":"bug","message":"a\u0000b","page":"ホーム"}`},
		{http.MethodPost, "/api/feedback", `{"kind":"bug","message":"ふつう","page":"ホー\u0000ム"}`},
		{http.MethodPut, "/api/look", `{"body":3000000000,"star":0,"hat":0}`},
		{http.MethodPut, "/api/look", `{"body":1,"star":3000000000,"hat":0}`},
		{http.MethodPut, "/api/look", `{"body":1,"star":0,"hat":3000000000}`},
		{http.MethodPost, "/api/outfits/3000000000/equip", ``},
		// やめた回の開始時刻がない・時刻の形でない（#328）
		{http.MethodPost, "/api/pomodoro/cancel", ``},
		{http.MethodPost, "/api/pomodoro/cancel", `{}`},
		{http.MethodPost, "/api/pomodoro/cancel", `{"startedAt":"きのう"}`},
	} {
		rec := httptest.NewRecorder()
		r.ServeHTTP(rec, httptest.NewRequest(c.method, c.path, strings.NewReader(c.body)))
		if rec.Code != http.StatusBadRequest || !strings.Contains(rec.Body.String(), `"invalid_input"`) {
			t.Errorf("%s %s %s → %d %s（ほしいのは 400 invalid_input）", c.method, c.path, c.body, rec.Code, rec.Body.String())
		}
	}
}
