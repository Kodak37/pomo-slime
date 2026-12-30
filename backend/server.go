package main

import (
	"context"
	"errors"
	"log"
	"net"
	"net/http"
	"time"
)

// shutdownGrace は止める合図を受けてから、処理中のリクエストを待つ長さ。
// /api/ の上限（apiDeadline の10秒）と同じにして、上限まで続く書き込みが終わるのを待つ（#323）
const shutdownGrace = 10 * time.Second

// runServer は ln でリクエストを受け、ctx が終わったら（SIGTERM など）新しい接続を止めて、
// 処理中のリクエストの返事が返るまで（最大 grace）待ってから戻る（#323）。
//
// 以前は Shutdown を別の goroutine で呼び、main は ListenAndServe が戻るとすぐ終わっていた。
// Shutdown を呼ぶと ListenAndServe はすぐ ErrServerClosed で戻るので、Shutdown が処理中の
// リクエストを待っている途中でプロセスが終わり、デプロイの瞬間の完了の送信が切れていた。
// Go の文書も「Shutdown が戻るまでプログラムを終わらせないこと」と書いている。
func runServer(ctx context.Context, srv *http.Server, ln net.Listener, grace time.Duration) error {
	serveErr := make(chan error, 1)
	go func() { serveErr <- srv.Serve(ln) }()

	select {
	case err := <-serveErr:
		// 合図の前に止まった（ポートの問題など）
		if errors.Is(err, http.ErrServerClosed) {
			return nil
		}
		return err
	case <-ctx.Done():
	}

	log.Println("止める合図を受けた。処理中のリクエストを待って閉じる")
	shutdownCtx, cancel := context.WithTimeout(context.Background(), grace)
	defer cancel()
	err := srv.Shutdown(shutdownCtx)
	if err != nil {
		// 待ちきれなかった。残った接続は切って終わる
		log.Println("処理中のリクエストを待ちきれなかった:", err)
		_ = srv.Close()
	}
	// Serve の goroutine が戻るのも見届ける
	if serr := <-serveErr; serr != nil && !errors.Is(serr, http.ErrServerClosed) {
		return serr
	}
	return err
}
