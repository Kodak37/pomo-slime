package handler

import (
	"net/http"
	"strconv"

	"github.com/go-chi/chi/v5"
)

// pathID はURLの {id} を正の整数として読む。読めなければ 400 を返して ok=false。
// （以前は Atoi の失敗を無視して id=0 のまま進み、500 になっていた）
// DB の id は INTEGER（32ビット）なので、それに入らない数も 400 にする（#326。前は DB に断られて 500）
func pathID(w http.ResponseWriter, r *http.Request) (int, bool) {
	id, err := strconv.ParseInt(chi.URLParam(r, "id"), 10, 32)
	if err != nil || id <= 0 {
		writeErrorCode(w, http.StatusBadRequest, "invalid_input")
		return 0, false
	}
	return int(id), true
}
