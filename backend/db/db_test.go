package db

import (
	"context"
	"errors"
	"fmt"
	"os"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/lib/pq"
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

// testDB は TEST_DATABASE_URL の DB を DB に入れ、表をそろえる（#329）。無ければスキップ。
// model のテストが同じ DB で同時に表を作ることがあるので、重なって失敗したときは少しおいて作り直す
func testDB(t *testing.T) {
	t.Helper()
	url := os.Getenv("TEST_DATABASE_URL")
	if url == "" {
		t.Skip("TEST_DATABASE_URL が未設定なのでDBテストをスキップ")
	}
	conn, err := open(url)
	if err != nil {
		t.Fatalf("DB に届かない: %v", err)
	}
	saved := DB
	DB = conn
	t.Cleanup(func() {
		conn.Close()
		DB = saved
	})
	ctx := context.Background()
	for i := 0; ; i++ {
		err = createTables(ctx)
		if err == nil {
			err = migrate(ctx)
		}
		if err == nil {
			return
		}
		if i == 3 {
			t.Fatalf("表を作れない: %v", err)
		}
		time.Sleep(200 * time.Millisecond)
	}
}

// holdRow は別の接続でトランザクションを開き、slimes の1行を FOR UPDATE で持ったままにする。
// 返した関数を呼ぶと閉じる。デプロイのときに残っていた「詰まったトランザクション」のかわり
func holdRow(t *testing.T, table, key string) func() {
	t.Helper()
	ctx := context.Background()
	tx, err := DB.BeginTx(ctx, nil)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := tx.ExecContext(ctx, fmt.Sprintf(`SELECT 1 FROM %s WHERE user_id = $1 FOR UPDATE`, table), key); err != nil {
		tx.Rollback()
		t.Fatal(err)
	}
	var once sync.Once
	release := func() { once.Do(func() { tx.Rollback() }) }
	t.Cleanup(release)
	return release
}

// 列がそろった DB では、slimes の行を持ったトランザクションが開いていても、移行は待たずに終わり、
// そのあいだもほかの人の slimes が読める（#329 の完了の条件）。
// もとは列があっても ALTER TABLE を流していたので、ここで行を持たれた表のロック待ちに入り、後ろの読み書きも止まっていた
func TestMigrateDoesNotWaitOnHeldRow(t *testing.T) {
	testDB(t)
	ctx := context.Background()
	held, other := "test-329-held", "test-329-other"
	for _, id := range []string{held, other} {
		if _, err := DB.ExecContext(ctx, `INSERT INTO slimes (user_id) VALUES ($1) ON CONFLICT DO NOTHING`, id); err != nil {
			t.Fatal(err)
		}
	}
	t.Cleanup(func() {
		DB.ExecContext(context.Background(), `DELETE FROM slimes WHERE user_id = ANY($1)`, pq.Array([]string{held, other}))
	})

	stmts, err := missingDDL(ctx)
	if err != nil {
		t.Fatal(err)
	}
	if len(stmts) != 0 {
		t.Fatalf("そろった DB なのに流す文がある: %v", stmts)
	}

	release := holdRow(t, "slimes", held)
	defer release()

	// 2台目の起動（移行）。待ちに入るなら5秒で打ち切って落とす
	mctx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()
	start := time.Now()
	errc := make(chan error, 1)
	go func() { errc <- migrate(mctx) }()

	// 移行と同じ時に、行を持たれていない人のスライムが読める（1台目の GET /api/slime のかわり）
	rctx, rcancel := context.WithTimeout(ctx, 3*time.Second)
	defer rcancel()
	var name string
	if err := DB.QueryRowContext(rctx, `SELECT name FROM slimes WHERE user_id = $1`, other).Scan(&name); err != nil {
		t.Fatalf("移行の最中に、ほかの人のスライムが読めない: %v", err)
	}
	if err := <-errc; err != nil {
		t.Fatalf("行を持ったトランザクションがあると移行が終わらない: %v", err)
	}
	if d := time.Since(start); d > 2*time.Second {
		t.Errorf("移行に %v かかった（ロックを待っている）", d)
	}
}

// 列が足りず ALTER TABLE が要るときに、ロックが取れなければ、短く待っては流し直し、
// 決めた回数でやめて分かることばのエラーを返す。いつまでも待ちつづけない（#329）
func TestExecDDLGivesUpOnLock(t *testing.T) {
	testDB(t)
	ctx := context.Background()
	const table = "test_329_lock"
	if _, err := DB.ExecContext(ctx, `DROP TABLE IF EXISTS `+table); err != nil {
		t.Fatal(err)
	}
	if _, err := DB.ExecContext(ctx, `CREATE TABLE `+table+` (user_id TEXT PRIMARY KEY); INSERT INTO `+table+` VALUES ('a')`); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { DB.ExecContext(context.Background(), `DROP TABLE IF EXISTS `+table) })

	oldTimeout, oldAttempts, oldWait := ddlLockTimeout, ddlAttempts, ddlWait
	ddlLockTimeout, ddlAttempts, ddlWait = 200*time.Millisecond, 3, 50*time.Millisecond
	defer func() { ddlLockTimeout, ddlAttempts, ddlWait = oldTimeout, oldAttempts, oldWait }()

	stmt := `ALTER TABLE ` + table + ` ADD COLUMN IF NOT EXISTS x INTEGER`
	release := holdRow(t, table, "a")
	start := time.Now()
	err := execDDL(ctx, stmt)
	if err == nil {
		t.Fatal("ロックが取れないのにエラーにならなかった")
	}
	if !isLockTimeout(err) || !strings.Contains(err.Error(), "表のロックが取れない") {
		t.Errorf("ロック待ちと分かるエラーになっていない: %v", err)
	}
	// 3回×200ms ＋ 2回×50ms。いつまでも待たない
	if d := time.Since(start); d > 3*time.Second {
		t.Errorf("あきらめるまで %v かかった", d)
	}

	release()

	// 待っているあいだにトランザクションが閉じれば、流し直しで足せる
	ddlAttempts = 10
	release = holdRow(t, table, "a")
	go func() {
		time.Sleep(300 * time.Millisecond)
		release()
	}()
	if err := execDDL(ctx, stmt); err != nil {
		t.Fatalf("トランザクションが閉じたあとも足せない: %v", err)
	}
	var n int
	if err := DB.QueryRowContext(ctx, `SELECT count(*) FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = $1 AND column_name = 'x'`, table).Scan(&n); err != nil || n != 1 {
		t.Errorf("列が足されていない: n=%d err=%v", n, err)
	}
}

// ロック待ち（lock_timeout）ではないエラーは、流し直さずにすぐ返す（#329）
func TestExecDDLOtherErrorNoRetry(t *testing.T) {
	testDB(t)
	oldWait := ddlWait
	ddlWait = 2 * time.Second
	defer func() { ddlWait = oldWait }()
	start := time.Now()
	err := execDDL(context.Background(), `ALTER TABLE test_329_no_such_table ADD COLUMN x INTEGER`)
	if err == nil || isLockTimeout(err) {
		t.Fatalf("無い表へのエラーが返らない: %v", err)
	}
	if d := time.Since(start); d > time.Second {
		t.Errorf("ロック待ちではないのに流し直した（%v）", d)
	}
}
