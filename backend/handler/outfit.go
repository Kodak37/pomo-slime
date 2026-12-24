package handler

import (
	"encoding/json"
	"net/http"
	"pomodoro-slime/model"
)

func GetOutfits(w http.ResponseWriter, r *http.Request) {
	uid := GetUserID(r)
	list, err := model.GetOutfits(uid)
	if err != nil {
		http.Error(w, "internal error", http.StatusInternalServerError)
		return
	}
	json.NewEncoder(w).Encode(list)
}

func BuyOutfit(w http.ResponseWriter, r *http.Request) {
	uid := GetUserID(r)
	id, ok := pathID(w, r)
	if !ok {
		return
	}
	list, err := model.BuyOutfit(uid, id)
	if err != nil {
		http.Error(w, "internal error", http.StatusInternalServerError)
		return
	}
	json.NewEncoder(w).Encode(list)
}

func EquipOutfit(w http.ResponseWriter, r *http.Request) {
	uid := GetUserID(r)
	id, ok := pathID(w, r)
	if !ok {
		return
	}
	list, err := model.EquipOutfit(uid, id)
	if err == model.ErrNotOwned {
		http.Error(w, "not owned", http.StatusConflict)
		return
	}
	if err != nil {
		http.Error(w, "internal error", http.StatusInternalServerError)
		return
	}
	json.NewEncoder(w).Encode(list)
}
