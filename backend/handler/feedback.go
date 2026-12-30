package handler

import (
	"encoding/json"
	"net/http"
	"os"
	"strconv"
	"strings"

	"github.com/go-chi/chi/v5"

	"pomodoro-slime/model"
)

// ひとこと送る（#154）

// SendFeedback は感想・不具合を受け取る。だれでも（ログインしていれば）送れる
func SendFeedback(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Kind    string `json:"kind"`
		Message string `json:"message"`
		Page    string `json:"page"`
	}
	r.Body = http.MaxBytesReader(w, r.Body, 16<<10)
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeErrorCode(w, http.StatusBadRequest, "invalid_input")
		return
	}
	if err := model.SendFeedback(r.Context(), GetUserID(r), body.Kind, body.Message, body.Page, r.UserAgent()); err != nil {
		writeError(w, r, err)
		return
	}
	WriteJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

// isAdmin は、このリクエストの人が管理者か。環境変数 ADMIN_EMAILS（カンマ区切り）に、ログインのメールアドレスがあれば管理者。
// メールアドレスをコードやリポジトリに書かないよう、環境変数で決める。空なら管理者はいない。
// メールアドレスが本人のものと確かめ済み（Google か GitHub でのログイン）でなければ、合っていても管理者にしない（#262）
func isAdmin(r *http.Request) bool {
	email := strings.ToLower(GetEmail(r))
	if email == "" || !IsEmailVerified(r) {
		return false
	}
	for _, a := range strings.Split(os.Getenv("ADMIN_EMAILS"), ",") {
		if strings.ToLower(strings.TrimSpace(a)) == email {
			return true
		}
	}
	return false
}

// ListFeedback は届いた声の一覧（管理者だけ）
func ListFeedback(w http.ResponseWriter, r *http.Request) {
	if !isAdmin(r) {
		writeErrorCode(w, http.StatusForbidden, "forbidden")
		return
	}
	list, err := model.ListFeedback(r.Context(), 200)
	if err != nil {
		writeError(w, r, err)
		return
	}
	WriteJSON(w, http.StatusOK, list)
}

// SetFeedbackDone は対応したかどうかの印を付ける（管理者だけ）
func SetFeedbackDone(w http.ResponseWriter, r *http.Request) {
	if !isAdmin(r) {
		writeErrorCode(w, http.StatusForbidden, "forbidden")
		return
	}
	id, err := strconv.ParseInt(chi.URLParam(r, "id"), 10, 64)
	if err != nil {
		writeErrorCode(w, http.StatusBadRequest, "invalid_input")
		return
	}
	// done は *bool で読む。bool だと書き忘れた {} が false と同じになり、印が黙って外れる（#338）
	var body struct {
		Done *bool `json:"done"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil || body.Done == nil {
		writeErrorCode(w, http.StatusBadRequest, "invalid_input")
		return
	}
	if err := model.SetFeedbackDone(r.Context(), id, *body.Done); err != nil {
		writeError(w, r, err)
		return
	}
	WriteJSON(w, http.StatusOK, map[string]bool{"ok": true})
}
