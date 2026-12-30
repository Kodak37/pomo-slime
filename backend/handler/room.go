package handler

import (
	"encoding/json"
	"net/http"
	"pomodoro-slime/model"
)

func GetRoom(w http.ResponseWriter, r *http.Request) {
	uid := GetUserID(r)
	room, err := model.GetRoomSettings(r.Context(), uid)
	if err != nil {
		writeError(w, r, err)
		return
	}
	WriteJSON(w, http.StatusOK, room)
}

func UpdateRoom(w http.ResponseWriter, r *http.Request) {
	uid := GetUserID(r)
	var body struct {
		Theme string `json:"theme"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil || body.Theme == "" {
		writeErrorCode(w, http.StatusBadRequest, "invalid_input")
		return
	}
	room, err := model.UpdateRoomTheme(r.Context(), uid, body.Theme)
	if err != nil {
		writeError(w, r, err)
		return
	}
	WriteJSON(w, http.StatusOK, room)
}
