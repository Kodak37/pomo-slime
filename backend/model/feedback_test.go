package model

import (
	"context"
	"database/sql"
	"errors"
	"strings"
	"testing"

	"pomodoro-slime/db"
)

// ひとこと送る（#154）: 種類と本文を確かめ、連投を止める
func TestFeedback(t *testing.T) {
	setupDB(t)
	uid := newTestUser(t)

	if err := SendFeedback(context.Background(), uid, "bug", "  ずかんが固まる  ", "ホーム", "test-agent"); err != nil {
		t.Fatal(err)
	}
	for _, c := range []struct{ kind, msg string }{
		{"spam", "知らない種類"},
		{"idea", "   "},
		{"idea", strings.Repeat("あ", FeedbackMaxRunes+1)},
	} {
		if err := SendFeedback(context.Background(), uid, c.kind, c.msg, "", ""); err != ErrInvalidFeedback {
			t.Fatalf("%q は受け付けないはず: %v", c.kind, err)
		}
	}
	if err := SendFeedback(context.Background(), uid, "idea", strings.Repeat("あ", FeedbackMaxRunes), "", ""); err != nil {
		t.Fatalf("上限ちょうどは受け付けるはず: %v", err)
	}
	all, err := ListFeedback(context.Background(), 1000)
	if err != nil {
		t.Fatal(err)
	}
	// 同じDBにほかのテストの分も残っているので、この人の分だけ見る
	var list []Feedback
	for _, f := range all {
		if f.UserID == uid {
			list = append(list, f)
		}
	}
	if len(list) != 2 || list[1].Message != "ずかんが固まる" || list[1].Page != "ホーム" {
		t.Fatalf("前後の空白を除いて保存されるはず: %+v", list)
	}

	// 1時間に5件まで
	for i := 0; i < 3; i++ {
		if err := SendFeedback(context.Background(), uid, "other", "まだ送れる", "", ""); err != nil {
			t.Fatalf("%d件目は送れるはず: %v", i+3, err)
		}
	}
	if err := SendFeedback(context.Background(), uid, "other", "6件目", "", ""); err != ErrTooMany {
		t.Fatalf("1時間に6件目は止めるはず: %v", err)
	}
	// 1時間より前の分は、1時間の数には入らない（1日の数には入る）
	if _, err := db.DB.Exec(`UPDATE feedback SET created_at = NOW() - INTERVAL '2 hours' WHERE user_id = $1`, uid); err != nil {
		t.Fatal(err)
	}
	if err := SendFeedback(context.Background(), uid, "other", "2時間たった", "", ""); err != nil {
		t.Fatalf("時間がたてば送れるはず: %v", err)
	}

	if err := SetFeedbackDone(context.Background(), list[0].ID, true); err != nil {
		t.Fatal(err)
	}
	var done bool
	if err := db.DB.QueryRow(`SELECT done FROM feedback WHERE id = $1`, list[0].ID).Scan(&done); err != nil || !done {
		t.Fatalf("印が付くはず: done=%v err=%v", done, err)
	}
	// ない番号は sql.ErrNoRows（ハンドラーで 404 not_found になる、#338）
	if err := SetFeedbackDone(context.Background(), 999999999, true); !errors.Is(err, sql.ErrNoRows) {
		t.Fatalf("ない番号は sql.ErrNoRows のはず: %v", err)
	}
}
