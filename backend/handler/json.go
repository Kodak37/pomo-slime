package handler

import (
	"encoding/json"
	"log"
	"net/http"
)

// WriteJSON は v を JSON にして返す。Content-Type: application/json を必ず付ける。
// 付けないと Go が中身から推測して text/plain にしてしまい、securityHeaders の nosniff と食い違う。
// 書く途中で失敗したら（相手が先に切ったなど）、返事はもう直せないのでログにだけ残す。
func WriteJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	if err := json.NewEncoder(w).Encode(v); err != nil {
		log.Println("返事を書けなかった:", err)
	}
}
