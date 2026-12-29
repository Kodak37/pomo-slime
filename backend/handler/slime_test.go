package handler

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

// 見えない名前・表示が崩れる名前は、DB に届く前に 400 invalid_input で断る（#277）
func TestUpdateNameRejectsBadNames(t *testing.T) {
	for _, body := range []string{
		`{"name":"   "}`,
		`{"name":"ぷる\nるん"}`,
		`{"name":"abc\u202edef"}`,
		`{"name":"ぷる\u200bるん"}`,
		`{"name":"あいうえおかきくけこさしすせそたちつてとな"}`,
		`{"name":""}`,
		`not json`,
	} {
		req := httptest.NewRequest(http.MethodPut, "/api/slime/name", strings.NewReader(body))
		rec := httptest.NewRecorder()
		UpdateName(rec, req)
		if rec.Code != http.StatusBadRequest || !strings.Contains(rec.Body.String(), `"invalid_input"`) {
			t.Errorf("%s → %d %s（ほしいのは 400 invalid_input）", body, rec.Code, rec.Body.String())
		}
	}
}
