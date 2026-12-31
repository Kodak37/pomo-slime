package model

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"testing"
	"time"

	"pomodoro-slime/db"
)

// まだスライムを開いていない人（最初の GET /api/slime の前で、slimes に行がない人）への返事を道ごとに固定する（#342）。
//   - 読む道（GET /api/look・GET /api/room）は、初めの値を返す
//   - 書きこむ道は、どれも sql.ErrNoRows（ハンドラーで 404 not_found）で断り、何も保存しない
//
// 前は GET /api/look だけ 404、PUT /api/room と POST /api/feedback は 200 で、スライムのいない人のテーマや声が保存されていた
func TestNoSlimeResponses(t *testing.T) {
	setupDB(t)
	ctx := context.Background()
	uid := fmt.Sprintf("test-noslime342-%d", time.Now().UnixNano())
	t.Cleanup(func() {
		db.DB.Exec(`DELETE FROM feedback WHERE user_id = $1`, uid)
		db.DB.Exec(`DELETE FROM room_settings WHERE user_id = $1`, uid)
		db.DB.Exec(`DELETE FROM user_outfits WHERE user_id = $1`, uid)
		db.DB.Exec(`DELETE FROM slimes WHERE user_id = $1`, uid)
	})

	// GET /api/look: 初めの見た目（からだは最初の色・星はもとのまま・帽子なし）
	l, err := GetLook(ctx, uid)
	if err != nil {
		t.Fatalf("GetLook: %v（初めの見た目を返すはず）", err)
	}
	if l.Body != 1 || l.Star != 0 || l.Hat != 0 || l.HatType != "none" || l.StarColor != "" || l.BodyColor == "" {
		t.Fatalf("GetLook = %+v, want 初めの見た目", l)
	}
	// GET /api/room: 初めのテーマ
	room, err := GetRoomSettings(ctx, uid)
	if err != nil || room.Theme != "warm" {
		t.Fatalf("GetRoomSettings = %+v, %v; want warm", room, err)
	}

	writes := []struct {
		route string
		call  func() error
	}{
		{"PUT /api/look", func() error { _, err := SetLook(ctx, uid, 1, 0, 0); return err }},
		{"PUT /api/slime/name", func() error { _, err := UpdateName(ctx, uid, "ぷる"); return err }},
		{"POST /api/pomodoro/start", func() error { _, _, err := StartPomodoro(ctx, uid, 25, "food"); return err }},
		{"POST /api/pomodoro/done", func() error { _, err := AddPomodoroCoins(ctx, uid); return err }},
		{"POST /api/pomodoro/cancel", func() error { _, err := CancelPomodoro(ctx, uid, time.Now()); return err }},
		{"PUT /api/room", func() error { _, err := UpdateRoomTheme(ctx, uid, "warm"); return err }},
		{"POST /api/feedback", func() error { return SendFeedback(ctx, uid, "bug", "まだ開いていない", "せってい", "test") }},
	}
	for _, w := range writes {
		if err := w.call(); !errors.Is(err, sql.ErrNoRows) {
			t.Errorf("%s: err = %v, want sql.ErrNoRows（404 not_found）", w.route, err)
		}
	}

	// 何も保存されていない（スライムも勝手に作られていない）
	for _, table := range []string{"slimes", "room_settings", "feedback", "user_outfits"} {
		var n int
		if err := db.DB.QueryRow(`SELECT COUNT(*) FROM `+table+` WHERE user_id = $1`, uid).Scan(&n); err != nil {
			t.Fatal(err)
		}
		if n != 0 {
			t.Errorf("%s に %d 行入った（スライムのいない人のデータは保存しない）", table, n)
		}
	}
}

// 一度スライムを開けば、同じ道はふつうに通る（上のテストが「いつも断る」になっていないことの確かめ）
func TestWithSlimeWritesSucceed(t *testing.T) {
	setupDB(t)
	ctx := context.Background()
	uid := newTestUser(t)
	t.Cleanup(func() { db.DB.Exec(`DELETE FROM feedback WHERE user_id = $1`, uid) })
	if _, err := UpdateRoomTheme(ctx, uid, "warm"); err != nil {
		t.Fatalf("UpdateRoomTheme: %v", err)
	}
	if err := SendFeedback(ctx, uid, "idea", "開いたあと", "せってい", "test"); err != nil {
		t.Fatalf("SendFeedback: %v", err)
	}
	if _, err := SetLook(ctx, uid, 1, 0, 0); err != nil {
		t.Fatalf("SetLook: %v", err)
	}
}
