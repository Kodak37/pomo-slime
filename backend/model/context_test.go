package model

import (
	"context"
	"errors"
	"testing"
	"time"

	"pomodoro-slime/db"
)

// 取り消した context で呼ぶと、DB に問い合わせずすぐ context.Canceled が返る（#313）。
// 読むだけの関数と、トランザクションを使う書く関数の両方で確かめる
func TestCanceledContextStopsDB(t *testing.T) {
	setupDB(t)
	uid := newTestUser(t)
	if _, err := GetOrCreateSlime(context.Background(), uid); err != nil {
		t.Fatal(err)
	}
	ctx, cancel := context.WithCancel(context.Background())
	cancel()

	calls := map[string]func() error{
		"GetSlime": func() error { _, err := GetSlime(ctx, uid); return err },
		"GetLogs":  func() error { _, err := GetLogs(ctx, uid, 10); return err },
		"CompletePomodoro": func() error {
			_, err := CompletePomodoro(ctx, uid)
			return err
		},
		"SetLook": func() error { _, err := SetLook(ctx, uid, 1, 0, 0); return err },
	}
	for name, call := range calls {
		start := time.Now()
		err := call()
		if !errors.Is(err, context.Canceled) {
			t.Errorf("%s: err = %v（ほしいのは context.Canceled）", name, err)
		}
		if d := time.Since(start); d > time.Second {
			t.Errorf("%s: 返るまで %v かかった（すぐ返ってほしい）", name, d)
		}
	}
}

// 時間の上限をすぎると、DB の重い問い合わせも途中で止まる（#313）
func TestDeadlineStopsSlowQuery(t *testing.T) {
	setupDB(t)
	ctx, cancel := context.WithTimeout(context.Background(), 200*time.Millisecond)
	defer cancel()
	start := time.Now()
	_, err := db.DB.ExecContext(ctx, `SELECT pg_sleep(5)`)
	if err == nil {
		t.Fatal("5秒待つ問い合わせが、上限をすぎても止まらなかった")
	}
	if d := time.Since(start); d > 2*time.Second {
		t.Errorf("止まるまで %v かかった（上限は 200ms）", d)
	}
	// 止めた接続は捨てられ、次の問い合わせはふつうに通る
	var one int
	if err := db.DB.QueryRowContext(context.Background(), `SELECT 1`).Scan(&one); err != nil || one != 1 {
		t.Errorf("止めたあとの問い合わせが通らない: %v", err)
	}
}
