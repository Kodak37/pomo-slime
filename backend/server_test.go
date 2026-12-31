package main

import (
	"context"
	"io"
	"net"
	"net/http"
	"testing"
	"time"
)

// startTestServer は、入ったら合図を出し、release が閉じるまで返事をしないハンドラーで
// runServer を動かす。ctx が終わると runServer が止まる
func startTestServer(t *testing.T, ctx context.Context, grace time.Duration) (url string, entered <-chan struct{}, release chan struct{}, done <-chan error) {
	t.Helper()
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	in := make(chan struct{})
	rel := make(chan struct{})
	h := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		close(in)
		<-rel // DB の返事を待っている途中のつもり
		w.WriteHeader(http.StatusOK)
		_, _ = io.WriteString(w, "数えた")
	})
	srv := newServer(ln.Addr().String(), h)
	d := make(chan error, 1)
	go func() { d <- runServer(ctx, srv, ln, grace) }()
	return "http://" + ln.Addr().String() + "/api/pomodoro/done", in, rel, d
}

type result struct {
	status int
	body   string
	err    error
}

func post(url string) <-chan result {
	ch := make(chan result, 1)
	go func() {
		resp, err := http.Post(url, "application/json", nil)
		if err != nil {
			ch <- result{err: err}
			return
		}
		defer resp.Body.Close()
		b, _ := io.ReadAll(resp.Body)
		ch <- result{status: resp.StatusCode, body: string(b)}
	}()
	return ch
}

// 待つ時間の上限を過ぎたら、残った接続を切って止まる（いつまでも止まらないことはない）
func TestRunServerGivesUpAfterGrace(t *testing.T) {
	ctx, cancel := context.WithCancel(context.Background())
	url, entered, release, done := startTestServer(t, ctx, 200*time.Millisecond)
	defer close(release)
	res := post(url)
	<-entered
	cancel()

	select {
	case err := <-done:
		if err == nil {
			t.Fatal("待ちきれなかったのにエラーにならない")
		}
	case <-time.After(5 * time.Second):
		t.Fatal("上限を過ぎても止まらない")
	}
	if r := <-res; r.err == nil {
		t.Fatalf("上限を過ぎた接続が切れていない: %d", r.status)
	}
}

// 合図がないまま待ち受けが失敗したら、そのエラーを返す
func TestRunServerReturnsServeError(t *testing.T) {
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	ln.Close() // 使えない待ち受け
	srv := newServer(ln.Addr().String(), http.NotFoundHandler())
	if err := runServer(context.Background(), srv, ln, time.Second); err == nil {
		t.Fatal("待ち受けの失敗がエラーにならない")
	}
}

// 止めるときの待ちは、/api/ の上限（apiTimeout）より長く、Render が待ってくれる30秒より短い（#324）。
// 上限と同じだと、合図の直前に始まった書き込みが境目で切られうる
func TestShutdownGraceFitsRender(t *testing.T) {
	const renderWait = 30 * time.Second // render.yaml に maxShutdownDelaySeconds がないときの初めの値
	if shutdownGrace <= apiTimeout {
		t.Errorf("shutdownGrace（%v）が /api/ の上限（%v）より長くない", shutdownGrace, apiTimeout)
	}
	if shutdownGrace > renderWait-5*time.Second {
		t.Errorf("shutdownGrace（%v）が Render の待ち（%v）に近すぎる。DB を閉じる時間が残らない", shutdownGrace, renderWait)
	}
}
