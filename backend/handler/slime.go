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
		http.Error(w, err.Error(), http.StatusInternalServerError)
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
		http.Error(w, "invalid name", http.StatusBadRequest)
		return
	}
	s, err := model.UpdateName(uid, body.Name)
	if err != nil {
		http.Error(w, "internal error", http.StatusInternalServerError)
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
		http.Error(w, "invalid body", http.StatusBadRequest)
		return
	}
	startedAt, durationMin, err := model.StartPomodoro(uid, body.DurationMin)
	if err != nil {
		http.Error(w, "internal error", http.StatusInternalServerError)
		return
	}
	json.NewEncoder(w).Encode(map[string]any{"startedAt": startedAt, "durationMin": durationMin})
}

// PomodoroComplete はポモドーロ完了の報酬を付与する。
// 作業時間はクライアントから受け取らず、開始時にサーバーが記録した値を使う。
func PomodoroComplete(w http.ResponseWriter, r *http.Request) {
	uid := GetUserID(r)
	s, err := model.AddPomodoroCoins(uid)
	switch err {
	case nil:
		json.NewEncoder(w).Encode(s)
	case model.ErrNotStarted:
		http.Error(w, "pomodoro not started", http.StatusConflict)
	case model.ErrTooEarly:
		http.Error(w, "pomodoro too early", http.StatusConflict)
	default:
		http.Error(w, "internal error", http.StatusInternalServerError)
	}
}

func Feed(w http.ResponseWriter, r *http.Request) {
	uid := GetUserID(r)
	// cost は餌の選択にのみ使う。実際のコスト・空腹回復量はサーバー定数で確定させる。
	var body struct {
		Cost int `json:"cost"`
	}
	json.NewDecoder(r.Body).Decode(&body)
	s, err := model.Feed(uid, body.Cost)
	if err != nil {
		http.Error(w, "internal error", http.StatusInternalServerError)
		return
	}
	json.NewEncoder(w).Encode(s)
}

func MinigameReward(w http.ResponseWriter, r *http.Request) {
	uid := GetUserID(r)
	// クライアントからはゲームIDと生スコアのみ受け取る。コイン額は受け取らない。
	var body struct {
		Game  string `json:"game"`
		Score int    `json:"score"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		http.Error(w, "invalid body", http.StatusBadRequest)
		return
	}
	s, awarded, err := model.ClaimMinigameReward(uid, body.Game, body.Score)
	if err != nil {
		switch err {
		case model.ErrUnknownGame:
			http.Error(w, "unknown game", http.StatusBadRequest)
		case model.ErrMinigameCooldown:
			http.Error(w, "too many requests", http.StatusTooManyRequests)
		default:
			http.Error(w, "internal error", http.StatusInternalServerError)
		}
		return
	}
	json.NewEncoder(w).Encode(struct {
		Awarded int          `json:"awarded"`
		Slime   *model.Slime `json:"slime"`
	}{awarded, s})
}
