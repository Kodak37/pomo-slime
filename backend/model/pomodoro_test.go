package model

import (
	"database/sql"
	"testing"
	"time"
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

	if _, err := AddPomodoroCoins(uid); err != ErrNotStarted {
		t.Fatalf("開始なし: err = %v, want ErrNotStarted", err)
	}
	if _, _, err := StartPomodoro(uid, 25); err != nil {
		t.Fatal(err)
	}
	if _, err := AddPomodoroCoins(uid); err != ErrTooEarly {
		t.Fatalf("開始直後: err = %v, want ErrTooEarly", err)
	}
	startedLongAgo(t, uid, 25)
	if _, err := AddPomodoroCoins(uid); err != nil {
		t.Fatalf("25分後: err = %v", err)
	}
	// 1回完了したら開始記録は消える（同じ開始で2回もらえない）
	if _, err := AddPomodoroCoins(uid); err != ErrNotStarted {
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
