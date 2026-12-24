package handler

import (
	"net/http"
	"strconv"

	"github.com/go-chi/chi/v5"
)

// pathID はURLの {id} を正の整数として読む。読めなければ 400 を返して ok=false。
// （以前は Atoi の失敗を無視して id=0 のまま進み、500 になっていた）
func pathID(w http.ResponseWriter, r *http.Request) (int, bool) {
	id, err := strconv.Atoi(chi.URLParam(r, "id"))
	if err != nil || id <= 0 {
		writeErrorCode(w, http.StatusBadRequest, "invalid_input")
		return 0, false
	}
	return id, true
}
