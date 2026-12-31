package model

import (
	"context"
	"database/sql"
	"testing"
	"time"
)

// 進行中の集中の開始時刻と予定の分数（#242）。別の端末で始めているかをフロントが見分けるのに使う
func TestInProgress(t *testing.T) {
	at := time.Date(2026, 12, 29, 12, 0, 0, 0, time.UTC)
	cases := []struct {
		name    string
		started sql.NullTime
		planned sql.NullInt64
		want    bool
	}{
		{"進行中", sql.NullTime{Time: at, Valid: true}, sql.NullInt64{Int64: 25, Valid: true}, true},
		{"進行中でない", sql.NullTime{}, sql.NullInt64{}, false},
		{"分数が欠けている", sql.NullTime{Time: at, Valid: true}, sql.NullInt64{}, false},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			gotAt, gotMin := inProgress(c.started, c.planned)
			if (gotAt != nil) != c.want || (gotMin != nil) != c.want {
				t.Fatalf("inProgress = %v, %v, want 進行中=%v", gotAt, gotMin, c.want)
			}
			if c.want && (!gotAt.Equal(at) || *gotMin != 25) {
				t.Fatalf("inProgress = %v, %d", *gotAt, *gotMin)
			}
		})
	}
}

// /api/slime の返事に、進行中の回の開始時刻と分数が入り、終えたら空になる（DBを使う）
func TestGetSlimeShowsPomodoroInProgress(t *testing.T) {
	setupDB(t)
	uid := newTestUser(t)

	s, err := GetSlime(context.Background(), uid)
	if err != nil {
		t.Fatal(err)
	}
	if s.PomodoroStartedAt != nil || s.PomodoroPlannedMin != nil {
		t.Fatalf("始める前なのに進行中になっている: %v %v", s.PomodoroStartedAt, s.PomodoroPlannedMin)
	}

	startedAt, _, err := StartPomodoro(context.Background(), uid, 25, CareFood)
	if err != nil {
		t.Fatal(err)
	}
	s, err = GetSlime(context.Background(), uid)
	if err != nil {
		t.Fatal(err)
	}
	if s.PomodoroStartedAt == nil || !s.PomodoroStartedAt.Equal(startedAt) || s.PomodoroPlannedMin == nil || *s.PomodoroPlannedMin != 25 {
		t.Fatalf("開始の返事と /api/slime の開始時刻がそろわない: start=%v slime=%v %v", startedAt, s.PomodoroStartedAt, s.PomodoroPlannedMin)
	}

	startedLongAgo(t, uid, 25)
	done, err := CompletePomodoro(context.Background(), uid)
	if err != nil {
		t.Fatal(err)
	}
	if done.PomodoroStartedAt != nil || done.PomodoroPlannedMin != nil {
		t.Fatalf("終えたのに進行中のまま: %v %v", done.PomodoroStartedAt, done.PomodoroPlannedMin)
	}
}
