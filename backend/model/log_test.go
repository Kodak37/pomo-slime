package model

import (
	"context"
	"testing"

	"pomodoro-slime/db"
)

// 記録が1000件を超えても、全期間の合計は全部を数える（#253）。
// /api/logs は新しい1000件までしか返さないので、きろくの「全期間」はこの合計を出す
func TestLogSummaryCountsBeyondListLimit(t *testing.T) {
	setupDB(t)
	uid := newTestUser(t)

	// 1001件: 25分が1000件（food 400・play 300・train 200・世話なし100）と、30分が1件（train）
	if _, err := db.DB.Exec(`
		INSERT INTO pomodoro_logs (user_id, duration_min, coins_earned, completed_at, care)
		SELECT $1, 25, 10, NOW() - make_interval(mins => g * 30),
		       CASE WHEN g <= 400 THEN 'food' WHEN g <= 700 THEN 'play' WHEN g <= 900 THEN 'train' ELSE NULL END
		FROM generate_series(1, 1000) AS g
	`, uid); err != nil {
		t.Fatal(err)
	}
	if _, err := db.DB.Exec(`
		INSERT INTO pomodoro_logs (user_id, duration_min, coins_earned, completed_at, care)
		VALUES ($1, 30, 10, NOW() - interval '100 days', 'train')
	`, uid); err != nil {
		t.Fatal(err)
	}

	logs, err := GetLogs(context.Background(), uid, 1000)
	if err != nil {
		t.Fatal(err)
	}
	if len(logs) != 1000 {
		t.Fatalf("一覧の件数 = %d（ほしいのは上限の1000）", len(logs))
	}

	s, err := GetLogSummary(context.Background(), uid)
	if err != nil {
		t.Fatal(err)
	}
	want := LogSummary{Count: 1001, Minutes: 1000*25 + 30, Care: CareSummary{Food: 400, Play: 300, Train: 201}}
	if s != want {
		t.Fatalf("合計 = %+v（ほしいのは %+v）", s, want)
	}
}

// 記録がひとつもない人は、すべて0になる
func TestLogSummaryEmpty(t *testing.T) {
	setupDB(t)
	uid := newTestUser(t)
	s, err := GetLogSummary(context.Background(), uid)
	if err != nil {
		t.Fatal(err)
	}
	if s != (LogSummary{}) {
		t.Fatalf("合計 = %+v（ほしいのは全部0）", s)
	}
}
