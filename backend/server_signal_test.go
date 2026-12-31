//go:build !windows

package main

// SIGTERM をこのプロセスに送るテスト。syscall.Kill は Windows にないので、Windows では組み立てない（#336）。
// 本番（Render）と CI は Linux なので、ここで確かめられる

import (
	"context"
	"net/http"
	"os/signal"
	"syscall"
	"testing"
	"time"
)

// 処理中のリクエストがあるときに SIGTERM を受けても、返事が返ってから止まる（#323）
func TestRunServerWaitsForInFlightRequestOnSIGTERM(t *testing.T) {
	ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGTERM)
	defer stop()

	url, entered, release, done := startTestServer(t, ctx, 5*time.Second)
	res := post(url)

	select {
	case <-entered:
	case <-time.After(5 * time.Second):
		t.Fatal("リクエストがハンドラーに届かない")
	}

	// Render が再デプロイのときに送るのと同じ合図を、このテストのプロセスに送る
	if err := syscall.Kill(syscall.Getpid(), syscall.SIGTERM); err != nil {
		t.Fatal(err)
	}
	select {
	case <-ctx.Done():
	case <-time.After(5 * time.Second):
		t.Fatal("SIGTERM が届かない")
	}

	// 処理中のあいだは止まらない（以前は約1msで終わっていた）
	select {
	case err := <-done:
		t.Fatalf("処理中のリクエストを待たずに止まった: %v", err)
	case <-time.After(300 * time.Millisecond):
	}

	// 止める合図のあとの新しい接続は受けない
	if resp, err := http.Post(url, "application/json", nil); err == nil {
		resp.Body.Close()
		t.Fatal("止める合図のあとも新しいリクエストを受けた")
	}

	close(release) // DB の返事が来た

	r := <-res
	if r.err != nil {
		t.Fatalf("処理中のリクエストが切れた: %v", r.err)
	}
	if r.status != http.StatusOK || r.body != "数えた" {
		t.Fatalf("返事がおかしい: %d %q", r.status, r.body)
	}
	select {
	case err := <-done:
		if err != nil {
			t.Fatalf("止まるときにエラー: %v", err)
		}
	case <-time.After(5 * time.Second):
		t.Fatal("返事のあとも止まらない")
	}
}
