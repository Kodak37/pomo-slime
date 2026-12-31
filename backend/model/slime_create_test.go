package model

import (
	"context"
	"fmt"
	"testing"
	"time"

	"pomodoro-slime/db"
)

// 初めて開いた人には、スライムと最初の着せ替え（id 1、着ている）が付く（#332）
func TestGetOrCreateSlimeCreatesForNewUser(t *testing.T) {
	setupDB(t)
	uid := newTestUser(t)

	var slimes, outfits int
	if err := db.DB.QueryRow(`SELECT COUNT(*) FROM slimes WHERE user_id = $1`, uid).Scan(&slimes); err != nil {
		t.Fatal(err)
	}
	if err := db.DB.QueryRow(`SELECT COUNT(*) FROM user_outfits WHERE user_id = $1 AND outfit_id = 1 AND equipped`, uid).Scan(&outfits); err != nil {
		t.Fatal(err)
	}
	if slimes != 1 || outfits != 1 {
		t.Fatalf("slimes=%d outfits=%d, want 1 / 1", slimes, outfits)
	}
}

// 2回目からは読むだけで、INSERT を流さない（#332）。
// 最初の着せ替えの行を消しておき、開き直しても戻ってこないことで確かめる
func TestGetOrCreateSlimeDoesNotInsertForExistingUser(t *testing.T) {
	setupDB(t)
	uid := newTestUser(t)
	if _, err := db.DB.Exec(`DELETE FROM user_outfits WHERE user_id = $1`, uid); err != nil {
		t.Fatal(err)
	}
	for i := 0; i < 3; i++ {
		if _, err := GetOrCreateSlime(context.Background(), uid); err != nil {
			t.Fatal(err)
		}
	}
	var outfits int
	if err := db.DB.QueryRow(`SELECT COUNT(*) FROM user_outfits WHERE user_id = $1`, uid).Scan(&outfits); err != nil {
		t.Fatal(err)
	}
	if outfits != 0 {
		t.Fatalf("2回目からの取得で user_outfits に %d 行入った（INSERT が流れている）", outfits)
	}
}

// 初めての人が2つの画面で同時に開いても、どちらもエラーにならず、スライムは1匹だけ（#332）
func TestGetOrCreateSlimeConcurrentFirstOpen(t *testing.T) {
	setupDB(t)
	uid := fmt.Sprintf("test-%s-%d", t.Name(), time.Now().UnixNano())
	t.Cleanup(func() {
		db.DB.Exec(`DELETE FROM user_outfits WHERE user_id = $1`, uid)
		db.DB.Exec(`DELETE FROM slimes WHERE user_id = $1`, uid)
	})
	ok := concurrently(5, func() error { _, err := GetOrCreateSlime(context.Background(), uid); return err })
	if ok != 5 {
		t.Fatalf("成功 %d / 5", ok)
	}
	var slimes, outfits int
	db.DB.QueryRow(`SELECT COUNT(*) FROM slimes WHERE user_id = $1`, uid).Scan(&slimes)
	db.DB.QueryRow(`SELECT COUNT(*) FROM user_outfits WHERE user_id = $1`, uid).Scan(&outfits)
	if slimes != 1 || outfits != 1 {
		t.Fatalf("slimes=%d outfits=%d, want 1 / 1", slimes, outfits)
	}
}
