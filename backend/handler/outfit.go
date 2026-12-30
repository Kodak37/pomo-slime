package handler

import (
	"encoding/json"
	"net/http"
	"pomodoro-slime/model"
)

func GetOutfits(w http.ResponseWriter, r *http.Request) {
	uid := GetUserID(r)
	list, err := model.GetOutfits(r.Context(), uid)
	if err != nil {
		writeError(w, r, err)
		return
	}
	WriteJSON(w, http.StatusOK, list)
}

func EquipOutfit(w http.ResponseWriter, r *http.Request) {
	uid := GetUserID(r)
	id, ok := pathID(w, r)
	if !ok {
		return
	}
	list, err := model.EquipOutfit(r.Context(), uid, id)
	if err != nil {
		writeError(w, r, err)
		return
	}
	WriteJSON(w, http.StatusOK, list)
}

// GetLook は部位ごとの見た目（からだの色・頭の星の色・あたま、#121）を返す
func GetLook(w http.ResponseWriter, r *http.Request) {
	look, err := model.GetLook(r.Context(), GetUserID(r))
	if err != nil {
		writeError(w, r, err)
		return
	}
	WriteJSON(w, http.StatusOK, look)
}

// SetLook は部位ごとの見た目を決める。body は必須、star と hat は 0 で「もとのまま／なし」
func SetLook(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Body int `json:"body"`
		Star int `json:"star"`
		Hat  int `json:"hat"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil || body.Body <= 0 || body.Star < 0 || body.Hat < 0 {
		writeErrorCode(w, http.StatusBadRequest, "invalid_input")
		return
	}
	look, err := model.SetLook(r.Context(), GetUserID(r), body.Body, body.Star, body.Hat)
	if err != nil {
		writeError(w, r, err)
		return
	}
	WriteJSON(w, http.StatusOK, look)
}
