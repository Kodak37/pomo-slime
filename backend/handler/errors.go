package handler

import (
	"context"
	"database/sql"
	"errors"
	"log"
	"net/http"

	"pomodoro-slime/model"
)

// writeError はエラーを {"error": "<コード>"} のJSONで返す。
// フロントはこのコードを見て、日本語の理由を通知に出す（frontend/src/lib/api.ts）。
// 想定外のエラーは中身をログにだけ残し、クライアントには "internal" とだけ返す。
// DB の処理がリクエストの上限（middleware.go の apiTimeout）で打ち切られたときは "timeout"。
// 送った人が画面を閉じて取り消されたときは、だれも受け取らないのでログに残さない。
func writeError(w http.ResponseWriter, r *http.Request, err error) {
	status, code := http.StatusInternalServerError, "internal"
	switch err {
	case model.ErrNotOwned, model.ErrLocked:
		status, code = http.StatusConflict, "not_owned"
	case model.ErrNotStarted:
		status, code = http.StatusConflict, "pomodoro_not_started"
	case model.ErrTooEarly:
		status, code = http.StatusConflict, "pomodoro_too_early"
	case model.ErrPetNotNow:
		status, code = http.StatusConflict, "pet_not_now"
	case model.ErrTooMany:
		status, code = http.StatusTooManyRequests, "too_many"
	case model.ErrUnknownTheme, model.ErrUnknownCare, model.ErrUnknownLook, model.ErrInvalidFeedback, model.ErrInvalidName:
		status, code = http.StatusBadRequest, "invalid_input"
	default:
		if errors.Is(err, sql.ErrNoRows) {
			status, code = http.StatusNotFound, "not_found"
			break
		}
		// 取り消し・時間切れは、DB の返すエラー（PostgreSQL の「取り消した」など）ではなく、
		// リクエストの context で見分ける（ドライバーによって返るエラーの形がちがうため）
		ctxErr := r.Context().Err()
		if errors.Is(err, context.DeadlineExceeded) || errors.Is(ctxErr, context.DeadlineExceeded) {
			log.Printf("時間内に終わらず打ち切った: %s %s: %v", r.Method, r.URL.Path, err)
			status, code = http.StatusServiceUnavailable, "timeout"
			break
		}
		if errors.Is(err, context.Canceled) || errors.Is(ctxErr, context.Canceled) {
			status, code = http.StatusServiceUnavailable, "canceled"
			break
		}
		log.Println("内部エラー:", err)
	}
	writeErrorCode(w, status, code)
}

func writeErrorCode(w http.ResponseWriter, status int, code string) {
	WriteJSON(w, status, map[string]string{"error": code})
}
