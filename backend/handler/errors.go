package handler

import (
	"database/sql"
	"encoding/json"
	"errors"
	"log"
	"net/http"

	"pomodoro-slime/model"
)

// writeError はエラーを {"error": "<コード>"} のJSONで返す。
// フロントはこのコードを見て、日本語の理由を通知に出す（frontend/src/lib/api.ts）。
// 想定外のエラーは中身をログにだけ残し、クライアントには "internal" とだけ返す。
func writeError(w http.ResponseWriter, err error) {
	status, code := http.StatusInternalServerError, "internal"
	switch err {
	case model.ErrNotEnoughCoins:
		status, code = http.StatusConflict, "not_enough_coins"
	case model.ErrNotOwned, model.ErrLocked:
		status, code = http.StatusConflict, "not_owned"
	case model.ErrNotStarted:
		status, code = http.StatusConflict, "pomodoro_not_started"
	case model.ErrTooEarly:
		status, code = http.StatusConflict, "pomodoro_too_early"
	case model.ErrMinigameCooldown:
		status, code = http.StatusTooManyRequests, "cooldown"
	case model.ErrUnknownGame, model.ErrUnknownTheme, model.ErrInvalidLayout:
		status, code = http.StatusBadRequest, "invalid_input"
	default:
		if errors.Is(err, sql.ErrNoRows) {
			status, code = http.StatusNotFound, "not_found"
			break
		}
		log.Println("内部エラー:", err)
	}
	writeErrorCode(w, status, code)
}

func writeErrorCode(w http.ResponseWriter, status int, code string) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	json.NewEncoder(w).Encode(map[string]string{"error": code})
}
