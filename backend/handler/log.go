package handler

import (
	"net/http"
	"pomodoro-slime/model"
)

func GetLogs(w http.ResponseWriter, r *http.Request) {
	uid := GetUserID(r)
	logs, err := model.GetLogs(r.Context(), uid, 1000)
	if err != nil {
		writeError(w, r, err)
		return
	}
	WriteJSON(w, http.StatusOK, logs)
}

// GetLogSummary は、これまでの記録の合計（回数・分・世話ごとの回数）を返す（#253）
func GetLogSummary(w http.ResponseWriter, r *http.Request) {
	uid := GetUserID(r)
	s, err := model.GetLogSummary(r.Context(), uid)
	if err != nil {
		writeError(w, r, err)
		return
	}
	WriteJSON(w, http.StatusOK, s)
}
