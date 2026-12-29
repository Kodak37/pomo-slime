package model

import (
	"strings"
	"testing"

	"pomodoro-slime/db"
)

// 記録の索引（#231）が作られ、人ごとの最新の記録を引くときに使われることを確かめる
func TestPomodoroLogsIndex(t *testing.T) {
	setupDB(t)

	var def string
	if err := db.DB.QueryRow(`SELECT indexdef FROM pg_indexes
		WHERE tablename = 'pomodoro_logs' AND indexname = 'pomodoro_logs_user_time'`).Scan(&def); err != nil {
		t.Fatalf("索引 pomodoro_logs_user_time が見つからない: %v", err)
	}
	if !strings.Contains(def, "user_id") || !strings.Contains(def, "completed_at DESC") {
		t.Fatalf("索引の中身がちがう: %s", def)
	}

	// テストの表は小さく、ふつうは頭から読むほうが速いと判断されるので、
	// 頭から読むのを止めたうえで、この索引を選べることを確かめる
	tx, err := db.DB.Begin()
	if err != nil {
		t.Fatal(err)
	}
	defer tx.Rollback()
	if _, err := tx.Exec(`SET LOCAL enable_seqscan = off`); err != nil {
		t.Fatal(err)
	}
	rows, err := tx.Query(`EXPLAIN SELECT MAX(completed_at) FROM pomodoro_logs WHERE user_id = 'someone'`)
	if err != nil {
		t.Fatal(err)
	}
	defer rows.Close()
	var plan strings.Builder
	for rows.Next() {
		var line string
		if err := rows.Scan(&line); err != nil {
			t.Fatal(err)
		}
		plan.WriteString(line + "\n")
	}
	if !strings.Contains(plan.String(), "pomodoro_logs_user_time") {
		t.Fatalf("索引が使われていない:\n%s", plan.String())
	}
}
