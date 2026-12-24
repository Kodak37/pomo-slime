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
		writeError(w, err)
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
		writeError(w, err)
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
	if err != nil {
		writeError(w, err)
		return
	}
	json.NewEncoder(w).Encode(list)
}
