package model

import (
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

func GetLogs(userID string, limit int) ([]PomodoroLog, error) {
	rows, err := db.DB.Query(`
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
