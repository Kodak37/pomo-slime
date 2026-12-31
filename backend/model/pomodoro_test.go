package model

import (
	"context"
	"database/sql"
	"testing"
	"time"

	"pomodoro-slime/db"
)

func TestCanComplete(t *testing.T) {
	now := time.Date(2026, 12, 24, 12, 0, 0, 0, time.UTC)
	at := func(d time.Duration) sql.NullTime { return sql.NullTime{Time: now.Add(-d), Valid: true} }
	min25 := sql.NullInt64{Int64: 25, Valid: true}
	cases := []struct {
		name    string
		started sql.NullTime
		planned sql.NullInt64
		want    error
	}{
		{"開始していない", sql.NullTime{}, sql.NullInt64{}, ErrNotStarted},
		{"25分経った", at(25 * time.Minute), min25, nil},
		{"一時停止で長くなった", at(40 * time.Minute), min25, nil},
		{"誤差30秒以内", at(25*time.Minute - 20*time.Second), min25, nil},
		{"10分しか経っていない", at(10 * time.Minute), min25, ErrTooEarly},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			if got := canComplete(c.started, c.planned, now); got != c.want {
				t.Fatalf("canComplete = %v, want %v", got, c.want)
			}
		})
	}
}

func TestPomodoroNeedsStartAndTime(t *testing.T) {
	setupDB(t)
	uid := newTestUser(t)

	if _, err := CompletePomodoro(context.Background(), uid); err != ErrNotStarted {
		t.Fatalf("開始なし: err = %v, want ErrNotStarted", err)
	}
	if _, _, err := StartPomodoro(context.Background(), uid, 25, ""); err != nil {
		t.Fatal(err)
	}
	if _, err := CompletePomodoro(context.Background(), uid); err != ErrTooEarly {
		t.Fatalf("開始直後: err = %v, want ErrTooEarly", err)
	}
	startedLongAgo(t, uid, 25)
	if _, err := CompletePomodoro(context.Background(), uid); err != nil {
		t.Fatalf("25分後: err = %v", err)
	}
	// 1回完了したら開始記録は消える（同じ開始で2回もらえない）
	if _, err := CompletePomodoro(context.Background(), uid); err != ErrNotStarted {
		t.Fatalf("2回目: err = %v, want ErrNotStarted", err)
	}
}

func TestClampDuration(t *testing.T) {
	for in, want := range map[int]int{0: 5, 5: 5, 25: 25, 60: 60, 999: 60} {
		if got := ClampDuration(in); got != want {
			t.Errorf("ClampDuration(%d) = %d, want %d", in, got, want)
		}
	}
}

func TestStreakAndTodayCount(t *testing.T) {
	setupDB(t)
	uid := newTestUser(t)

	startedLongAgo(t, uid, 25)
	s, err := CompletePomodoro(context.Background(), uid)
	if err != nil {
		t.Fatal(err)
	}
	if s.Streak != 1 || s.TodayCount != 1 {
		t.Fatalf("1回目: streak=%d today=%d, want 1/1", s.Streak, s.TodayCount)
	}

	// 休憩後すぐ次を始めた扱い → 連続2回目
	startedLongAgo(t, uid, 25)
	s, err = CompletePomodoro(context.Background(), uid)
	if err != nil {
		t.Fatal(err)
	}
	if s.Streak != 2 || s.TodayCount != 2 {
		t.Fatalf("2回目: streak=%d today=%d, want 2/2", s.Streak, s.TodayCount)
	}

	// コインはやめたので、集中を終えても slimes.coins は増えず、記録の coins_earned は 0（#304）
	var coins, earned int
	if err := db.DB.QueryRow(`SELECT coins FROM slimes WHERE user_id = $1`, uid).Scan(&coins); err != nil {
		t.Fatal(err)
	}
	if err := db.DB.QueryRow(`SELECT COALESCE(SUM(coins_earned), 0) FROM pomodoro_logs WHERE user_id = $1`, uid).Scan(&earned); err != nil {
		t.Fatal(err)
	}
	if coins != 0 || earned != 0 {
		t.Fatalf("coins=%d coins_earned の合計=%d, want 0/0", coins, earned)
	}

	// 最後の完了から1時間たつと、連続は途切れて表示上は0
	if _, err := db.DB.Exec(`UPDATE pomodoro_logs SET completed_at = completed_at - INTERVAL '1 hour' WHERE user_id = $1`, uid); err != nil {
		t.Fatal(err)
	}
	s, _ = GetSlime(context.Background(), uid)
	if s.Streak != 0 {
		t.Fatalf("1時間後: streak=%d, want 0", s.Streak)
	}

	// 間が空いてから次を始めても、集中しているあいだは0のまま（前の数を出さない、#334）
	if _, _, err := StartPomodoro(context.Background(), uid, 25, ""); err != nil {
		t.Fatal(err)
	}
	s, _ = GetSlime(context.Background(), uid)
	if s.Streak != 0 {
		t.Fatalf("間が空いてから始めた集中中: streak=%d, want 0", s.Streak)
	}
}

// 休憩のあと30分以内に始めたときは、集中しているあいだも前の数が出る（#334）
func TestStreakShownWhileFocusingAfterBreak(t *testing.T) {
	setupDB(t)
	uid := newTestUser(t)

	for i := 0; i < 2; i++ {
		startedLongAgo(t, uid, 25)
		if _, err := CompletePomodoro(context.Background(), uid); err != nil {
			t.Fatal(err)
		}
	}
	// 終えてから40分たった（表示の区切り30分は過ぎた）が、その20分後、つまり終えてから20分で始めていた
	if _, err := db.DB.Exec(`UPDATE pomodoro_logs SET completed_at = completed_at - INTERVAL '40 minutes' WHERE user_id = $1`, uid); err != nil {
		t.Fatal(err)
	}
	if _, err := db.DB.Exec(`UPDATE slimes SET pomodoro_started_at = NOW() - INTERVAL '20 minutes', pomodoro_planned_min = 25 WHERE user_id = $1`, uid); err != nil {
		t.Fatal(err)
	}
	s, err := GetSlime(context.Background(), uid)
	if err != nil {
		t.Fatal(err)
	}
	if s.Streak != 2 {
		t.Fatalf("休憩のあと20分で始めた集中中: streak=%d, want 2", s.Streak)
	}

	// 終えてから31分あとに始めていたら、もう途切れている
	if _, err := db.DB.Exec(`UPDATE slimes SET pomodoro_started_at = NOW() - INTERVAL '9 minutes' WHERE user_id = $1`, uid); err != nil {
		t.Fatal(err)
	}
	s, _ = GetSlime(context.Background(), uid)
	if s.Streak != 0 {
		t.Fatalf("終えて31分後に始めた集中中: streak=%d, want 0", s.Streak)
	}
}
