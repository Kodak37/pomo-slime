package db

import (
	"errors"
	"os"
	"strings"
	"testing"
	"time"
)

// 届かない DB を指しているときは、分かることばのエラーで止まり、DB を半端に残さない（#310）。DB は要らない
func TestInitUnreachable(t *testing.T) {
	saved := DB
	defer func() { DB = saved }()
	DB = nil
	t.Setenv("DATABASE_URL", "postgres://u:p@127.0.0.1:1/x?sslmode=disable&connect_timeout=2")
	oldWait := pingWait
	pingWait = 10 * time.Millisecond
	defer func() { pingWait = oldWait }()

	err := Init()
	if err == nil {
		t.Fatal("届かない DB なのにエラーにならなかった")
	}
	if !strings.Contains(err.Error(), "DB に届かない") {
		t.Errorf("エラーのことばが分かりにくい: %v", err)
	}
	if DB != nil {
		t.Error("失敗したのに DB が設定されている")
	}
}

// 接続の決まりが入っている（#310）。TEST_DATABASE_URL があるときだけ動く。
// テーブル作り（Init の後半）は model のテストが同じ DB で同時に行うので、ここでは開くところだけ確かめる
// （空の DB に CREATE TABLE IF NOT EXISTS を同時に流すと、PostgreSQL が重複エラーを返すことがある）
func TestInitPoolSettings(t *testing.T) {
	url := os.Getenv("TEST_DATABASE_URL")
	if url == "" {
		t.Skip("TEST_DATABASE_URL が未設定なのでDBテストをスキップ")
	}
	conn, err := open(url)
	if err != nil {
		t.Fatalf("DB に届かない: %v", err)
	}
	defer conn.Close()
	if got := conn.Stats().MaxOpenConnections; got != maxOpenConns {
		t.Errorf("同時に開く接続の上限 = %d, want %d", got, maxOpenConns)
	}
	if maxOpenConns != 10 {
		t.Errorf("上限は10のはず（Supabase 無料プランの上限より十分小さく）: %d", maxOpenConns)
	}
}

// 形の壊れた DATABASE_URL では、URL の中身（パスワード）をエラーに入れずに、すぐ止まる（#325）。DB は要らない。
// パスワードの記号を %23 のように書きかえ忘れたときに起きる
func TestInitBadDSNHidesSecret(t *testing.T) {
	const secret = "Sup3rSecret"
	cases := map[string]string{
		"スラッシュ":     "postgres://postgres:" + secret + "/x@localhost:5432/pomo?sslmode=disable",
		"シャープ":      "postgres://postgres:" + secret + "#x@localhost:5432/pomo?sslmode=disable",
		"パーセント":     "postgres://postgres:" + secret + "%zz@localhost:5432/pomo?sslmode=disable",
		"空白":        "postgres://postgres:" + secret + " x@localhost:5432/pomo?sslmode=disable",
		"key=value": "host=localhost password=" + secret + " 'oops",
	}
	for name, dsn := range cases {
		t.Run(name, func(t *testing.T) {
			saved := DB
			defer func() { DB = saved }()
			DB = nil
			t.Setenv("DATABASE_URL", dsn)

			start := time.Now()
			err := Init()
			if err == nil {
				t.Fatal("形の壊れた DATABASE_URL なのにエラーにならなかった")
			}
			msg := err.Error()
			if strings.Contains(msg, secret) {
				t.Errorf("エラーにパスワードが入っている: %q", msg)
			}
			if strings.Contains(msg, "postgres://") || strings.Contains(msg, "localhost") {
				t.Errorf("エラーに接続先が入っている: %q", msg)
			}
			if !errors.Is(err, errBadDSN) {
				t.Errorf("形の誤りと分かることばになっていない: %q", msg)
			}
			// 届くかを3回試さず、読んだところで止まる
			if d := time.Since(start); d > time.Second {
				t.Errorf("止まるまで %v かかった（つなぎに行っている）", d)
			}
			if DB != nil {
				t.Error("失敗したのに DB が設定されている")
			}
		})
	}
}

// 正しい形の URL は、記号を %23 のように書きかえてあれば読める（#325）。つなぎには行かない
func TestConnectorEscapedPassword(t *testing.T) {
	if _, err := connector("postgres://postgres:a%23b%2Fc%25d@localhost:5432/pomo?sslmode=disable"); err != nil {
		t.Errorf("書きかえた記号のパスワードが読めない: %v", err)
	}
	if _, err := connector("host=localhost user=postgres password='a#b' dbname=pomo sslmode=disable"); err != nil {
		t.Errorf("key=value の形が読めない: %v", err)
	}
}
