package model

import (
	"context"
	"pomodoro-slime/db"
	"time"
)

type PomodoroLog struct {
	ID          int       `json:"id"`
	DurationMin int       `json:"durationMin"`
	CoinsEarned int       `json:"coinsEarned"`
	CompletedAt time.Time `json:"completedAt"`
	// その回にした世話（food / play / train）。世話を選ぶようになる前の記録は空（#100）
	Care string `json:"care"`
}

func GetLogs(ctx context.Context, userID string, limit int) ([]PomodoroLog, error) {
	rows, err := db.DB.QueryContext(ctx, `
		SELECT id, duration_min, coins_earned, completed_at, COALESCE(care, '')
		FROM pomodoro_logs
		WHERE user_id = $1
		ORDER BY completed_at DESC LIMIT $2
	`, userID, limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var logs []PomodoroLog
	for rows.Next() {
		var l PomodoroLog
		if err := rows.Scan(&l.ID, &l.DurationMin, &l.CoinsEarned, &l.CompletedAt, &l.Care); err != nil {
			return nil, err
		}
		logs = append(logs, l)
	}
	// 読む途中で DB との接続が切れたなどのエラーは、ここで分かる（#248）。
	// 見ないと、途中までの一覧が「全部」として返ってしまう
	if err := rows.Err(); err != nil {
		return nil, err
	}
	if logs == nil {
		logs = []PomodoroLog{}
	}
	return logs, nil
}

// LogSummary は、その人のこれまでの記録の合計（#253）。
// /api/logs は新しい1000件までしか返さないので、「全期間」の回数・時間はここで数える
type LogSummary struct {
	Count   int `json:"count"`
	Minutes int `json:"minutes"`
	// 世話ごとの回数。世話を選ぶようになる前の記録（空）は数えない
	Care CareSummary `json:"care"`
}

type CareSummary struct {
	Food  int `json:"food"`
	Play  int `json:"play"`
	Train int `json:"train"`
}

func GetLogSummary(ctx context.Context, userID string) (LogSummary, error) {
	var s LogSummary
	err := db.DB.QueryRowContext(ctx, `
		SELECT COUNT(*),
		       COALESCE(SUM(duration_min), 0),
		       COUNT(*) FILTER (WHERE care = 'food'),
		       COUNT(*) FILTER (WHERE care = 'play'),
		       COUNT(*) FILTER (WHERE care = 'train')
		FROM pomodoro_logs
		WHERE user_id = $1
	`, userID).Scan(&s.Count, &s.Minutes, &s.Care.Food, &s.Care.Play, &s.Care.Train)
	return s, err
}
