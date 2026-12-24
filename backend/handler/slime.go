package handler

import (
	"encoding/json"
	"net/http"
	"pomodoro-slime/model"
)

func GetSlime(w http.ResponseWriter, r *http.Request) {
	uid := GetUserID(r)
	s, err := model.GetOrCreateSlime(uid)
	if err != nil {
		writeError(w, err)
		return
	}
	json.NewEncoder(w).Encode(s)
}

func UpdateName(w http.ResponseWriter, r *http.Request) {
	uid := GetUserID(r)
	var body struct {
		Name string `json:"name"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil || body.Name == "" || len([]rune(body.Name)) > 20 {
		writeErrorCode(w, http.StatusBadRequest, "invalid_input")
		return
	}
	s, err := model.UpdateName(uid, body.Name)
	if err != nil {
		writeError(w, err)
		return
	}
	json.NewEncoder(w).Encode(s)
}

// PomodoroStart は作業タイマーの開始をサーバーに記録する。
func PomodoroStart(w http.ResponseWriter, r *http.Request) {
	uid := GetUserID(r)
	var body struct {
		DurationMin int `json:"durationMin"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeErrorCode(w, http.StatusBadRequest, "invalid_input")
		return
	}
	startedAt, durationMin, err := model.StartPomodoro(uid, body.DurationMin)
	if err != nil {
		writeError(w, err)
		return
	}
	json.NewEncoder(w).Encode(map[string]any{"startedAt": startedAt, "durationMin": durationMin})
}

// PomodoroComplete はポモドーロ完了の報酬を付与する。
// 作業時間はクライアントから受け取らず、開始時にサーバーが記録した値を使う。
func PomodoroComplete(w http.ResponseWriter, r *http.Request) {
	uid := GetUserID(r)
	s, err := model.AddPomodoroCoins(uid)
	if err != nil {
		writeError(w, err)
		return
	}
	json.NewEncoder(w).Encode(s)
}
