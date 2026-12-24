package model

import (
	"fmt"
	"os"
	"sync"
	"testing"
	"time"

	"pomodoro-slime/db"
)

// DBを使うテスト。TEST_DATABASE_URL が無ければスキップする（CIではPostgreSQLを立てて実行）。
func setupDB(t *testing.T) {
	t.Helper()
	url := os.Getenv("TEST_DATABASE_URL")
	if url == "" {
		t.Skip("TEST_DATABASE_URL が未設定なのでDBテストをスキップ")
	}
	if db.DB == nil {
		os.Setenv("DATABASE_URL", url)
		if err := db.Init(); err != nil {
			t.Fatalf("DB初期化失敗: %v", err)
		}
	}
}

func newTestUser(t *testing.T) string {
	t.Helper()
	uid := fmt.Sprintf("test-%s-%d", t.Name(), time.Now().UnixNano())
	if _, err := GetOrCreateSlime(uid); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		db.DB.Exec(`DELETE FROM pomodoro_logs WHERE user_id = $1`, uid)
		db.DB.Exec(`DELETE FROM user_outfits WHERE user_id = $1`, uid)
		db.DB.Exec(`DELETE FROM user_furniture WHERE user_id = $1`, uid)
		db.DB.Exec(`DELETE FROM room_settings WHERE user_id = $1`, uid)
		db.DB.Exec(`DELETE FROM slimes WHERE user_id = $1`, uid)
	})
	return uid
}

// startedLongAgo は「durationMin 分のポモドーロを、十分前に開始した」状態を作る
func startedLongAgo(t *testing.T, uid string, durationMin int) {
	t.Helper()
	if _, err := db.DB.Exec(`
		UPDATE slimes SET pomodoro_started_at = NOW() - make_interval(mins => $1 + 1), pomodoro_planned_min = $1
		WHERE user_id = $2
	`, durationMin, uid); err != nil {
		t.Fatal(err)
	}
}

// 同時に n 回呼んで、成功した回数を返す
func concurrently(n int, f func() error) int {
	var wg sync.WaitGroup
	var mu sync.Mutex
	ok := 0
	start := make(chan struct{})
	for i := 0; i < n; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			<-start
			if f() == nil {
				mu.Lock()
				ok++
				mu.Unlock()
			}
		}()
	}
	close(start)
	wg.Wait()
	return ok
}

func TestPomodoroRewardIsGrantedOnceUnderConcurrency(t *testing.T) {
	setupDB(t)
	uid := newTestUser(t)

	startedLongAgo(t, uid, 25)
	ok := concurrently(10, func() error { _, err := AddPomodoroCoins(uid); return err })
	if ok != 1 {
		t.Fatalf("成功回数 = %d, want 1", ok)
	}
	s, _ := GetSlime(uid)
	if s.Coins != 10 || s.PomodoroCount != 1 {
		t.Fatalf("coins=%d count=%d, want 10 / 1", s.Coins, s.PomodoroCount)
	}
}

func TestMinigameRewardIsGrantedOnceUnderConcurrency(t *testing.T) {
	setupDB(t)
	uid := newTestUser(t)

	ok := concurrently(10, func() error { _, _, err := ClaimMinigameReward(uid, "merge", 10); return err })
	if ok != 1 {
		t.Fatalf("成功回数 = %d, want 1", ok)
	}
	s, _ := GetSlime(uid)
	if s.Coins != 10 { // スコア10 × 1コイン（スライムあわせ）を1回だけ
		t.Fatalf("coins=%d, want 10", s.Coins)
	}
}
