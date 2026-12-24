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
		http.Error(w, "internal error", http.StatusInternalServerError)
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
		http.Error(w, "internal error", http.StatusInternalServerError)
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
		http.Error(w, "internal error", http.StatusInternalServerError)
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
		http.Error(w, "invalid body", http.StatusBadRequest)
		return
	}
	err := model.UpdateFurnitureLayout(uid, id, body.X, body.Y, body.W, body.H)
	switch err {
	case nil:
	case model.ErrInvalidLayout:
		http.Error(w, "invalid layout", http.StatusBadRequest)
		return
	case model.ErrNotOwned:
		http.Error(w, "not owned", http.StatusConflict)
		return
	default:
		http.Error(w, "internal error", http.StatusInternalServerError)
		return
	}
	w.Write([]byte(`{"ok":true}`))
}
