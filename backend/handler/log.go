package handler

import (
	"net/http"
	"pomodoro-slime/model"
)

func GetLogs(w http.ResponseWriter, r *http.Request) {
	uid := GetUserID(r)
	logs, err := model.GetLogs(uid, 1000)
	if err != nil {
		writeError(w, err)
		return
	}
	WriteJSON(w, http.StatusOK, logs)
}
