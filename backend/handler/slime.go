package handler

import (
	"encoding/json"
	"net/http"
	"pomodoro-slime/model"
	"time"
)

func GetSlime(w http.ResponseWriter, r *http.Request) {
	uid := GetUserID(r)
	s, err := model.GetOrCreateSlime(r.Context(), uid)
	if err != nil {
		writeError(w, r, err)
		return
	}
	WriteJSON(w, http.StatusOK, s)
}

func UpdateName(w http.ResponseWriter, r *http.Request) {
	uid := GetUserID(r)
	var body struct {
		Name string `json:"name"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeErrorCode(w, http.StatusBadRequest, "invalid_input")
		return
	}
	// 空白だけ・見えない文字・向きを変える記号などは受け付けない（#277）
	name, err := model.CleanName(body.Name)
	if err != nil {
		writeError(w, r, err)
		return
	}
	s, err := model.UpdateName(r.Context(), uid, name)
	if err != nil {
		writeError(w, r, err)
		return
	}
	WriteJSON(w, http.StatusOK, s)
}

// PomodoroStart は作業タイマーの開始をサーバーに記録する。
func PomodoroStart(w http.ResponseWriter, r *http.Request) {
	uid := GetUserID(r)
	var body struct {
		DurationMin int    `json:"durationMin"`
		Care        string `json:"care"` // 今回する世話（food / play / train）。空ならごはん
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeErrorCode(w, http.StatusBadRequest, "invalid_input")
		return
	}
	startedAt, durationMin, err := model.StartPomodoro(r.Context(), uid, body.DurationMin, body.Care)
	if err != nil {
		writeError(w, r, err)
		return
	}
	WriteJSON(w, http.StatusOK, map[string]any{"startedAt": startedAt, "durationMin": durationMin})
}

// PomodoroCancel は、途中でやめた回の開始の記録を消す（#328）。
// startedAt は、その画面で始めた回の開始時刻（POST /api/pomodoro/start の返事のまま）
func PomodoroCancel(w http.ResponseWriter, r *http.Request) {
	uid := GetUserID(r)
	var body struct {
		StartedAt string `json:"startedAt"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeErrorCode(w, http.StatusBadRequest, "invalid_input")
		return
	}
	startedAt, err := time.Parse(time.RFC3339Nano, body.StartedAt)
	if err != nil {
		writeErrorCode(w, http.StatusBadRequest, "invalid_input")
		return
	}
	s, err := model.CancelPomodoro(r.Context(), uid, startedAt)
	if err != nil {
		writeError(w, r, err)
		return
	}
	WriteJSON(w, http.StatusOK, s)
}

// PomodoroComplete は、最後まで集中した回を数え、選んでいた世話をする。
// 作業時間はクライアントから受け取らず、開始時にサーバーが記録した値を使う。
func PomodoroComplete(w http.ResponseWriter, r *http.Request) {
	uid := GetUserID(r)
	s, err := model.CompletePomodoro(r.Context(), uid)
	if err != nil {
		writeError(w, r, err)
		return
	}
	WriteJSON(w, http.StatusOK, s)
}

// Pet は休憩中の触れ合い（なでる・話しかける）
func Pet(w http.ResponseWriter, r *http.Request) {
	s, err := model.Pet(r.Context(), GetUserID(r))
	if err != nil {
		writeError(w, r, err)
		return
	}
	WriteJSON(w, http.StatusOK, s)
}
