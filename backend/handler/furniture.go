package handler

import (
	"encoding/json"
	"net/http"
	"pomodoro-slime/model"
)

func GetFurniture(w http.ResponseWriter, r *http.Request) {
	uid := GetUserID(r)
	list, err := model.GetFurniture(uid)
	if err != nil {
		writeError(w, err)
		return
	}
	json.NewEncoder(w).Encode(list)
}

func BuyFurniture(w http.ResponseWriter, r *http.Request) {
	uid := GetUserID(r)
	id, ok := pathID(w, r)
	if !ok {
		return
	}
	list, err := model.BuyFurniture(uid, id)
	if err != nil {
		writeError(w, err)
		return
	}
	json.NewEncoder(w).Encode(list)
}

func ToggleFurniture(w http.ResponseWriter, r *http.Request) {
	uid := GetUserID(r)
	id, ok := pathID(w, r)
	if !ok {
		return
	}
	list, err := model.ToggleFurniture(uid, id)
	if err != nil {
		writeError(w, err)
		return
	}
	json.NewEncoder(w).Encode(list)
}

func UpdateFurnitureLayout(w http.ResponseWriter, r *http.Request) {
	uid := GetUserID(r)
	id, ok := pathID(w, r)
	if !ok {
		return
	}
	var body struct {
		X float64 `json:"x"`
		Y float64 `json:"y"`
		W float64 `json:"w"`
		H float64 `json:"h"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeErrorCode(w, http.StatusBadRequest, "invalid_input")
		return
	}
	err := model.UpdateFurnitureLayout(uid, id, body.X, body.Y, body.W, body.H)
	if err != nil {
		writeError(w, err)
		return
	}
	w.Write([]byte(`{"ok":true}`))
}
