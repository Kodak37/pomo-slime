package db

import (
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

// 接続の決まりが入っている（#310）。TEST_DATABASE_URL があるときだけ動く
func TestInitPoolSettings(t *testing.T) {
	url := os.Getenv("TEST_DATABASE_URL")
	if url == "" {
		t.Skip("TEST_DATABASE_URL が未設定なのでDBテストをスキップ")
	}
	t.Setenv("DATABASE_URL", url)
	if err := Init(); err != nil {
		t.Fatalf("DB初期化失敗: %v", err)
	}
	if got := DB.Stats().MaxOpenConnections; got != maxOpenConns {
		t.Errorf("同時に開く接続の上限 = %d, want %d", got, maxOpenConns)
	}
	if maxOpenConns != 10 {
		t.Errorf("上限は10のはず（Supabase 無料プランの上限より十分小さく）: %d", maxOpenConns)
	}
}
