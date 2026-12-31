package main

import (
	"context"
	"log"
	"mime"
	"net"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/go-chi/cors"
	"pomodoro-slime/db"
	"pomodoro-slime/handler"
)

func main() {
	if err := db.Init(); err != nil {
		log.Fatal("DB初期化失敗:", err)
	}
	if err := handler.InitAuth(); err != nil {
		log.Fatal("Auth初期化失敗:", err)
	}

	// 空腹度は読むときに経過時間から計算する（model.effectiveHungerSQL）。
	// 以前はここで5分ごとに全員分を -2 していたが、Renderの無料プランはアクセスがないと
	// 停止するため、だれも開いていない間は減らなかった。

	r := chi.NewRouter()
	// 入口の守り（#226）: 守りのヘッダーと、/api/ が受け取る中身の大きさの上限
	r.Use(securityHeaders)
	r.Use(limitAPIBody)
	// /api/ の DB の読み書きに時間の上限と取り消しを伝える（#313）
	r.Use(apiDeadline)
	r.Use(cors.Handler(cors.Options{
		AllowedOrigins: []string{"https://pomo-slime.onrender.com"},
		AllowedMethods: []string{"GET", "POST", "PUT"},
		AllowedHeaders: []string{"Content-Type", "Authorization"},
	}))

	// フロントエンドに渡すSupabase設定（認証不要）
	r.Get("/api/config", configHandler)

	// 今動いている版のコミット（Renderが RENDER_GIT_COMMIT を自動で設定する）。
	// mainマージ後のデプロイ確認（.github/workflows/deploy-check.yml）で使う。認証不要
	r.Get("/api/version", versionHandler)

	// DBまで届くかと、ログインの鍵を持っているかの確認（認証不要、鍵は #324）。
	// Supabaseの無料プロジェクトは7日ほど使われないと一時停止し、本番が起動できなくなる
	// （2026-12-24に実際に起きた）。.github/workflows/keep-alive.yml が毎日これを呼んで
	// DBに軽いクエリを流し、一時停止を防ぐ。
	r.Get("/api/health", healthHandler)

	// 認証が必要なAPIルート
	r.Group(func(r chi.Router) {
		r.Use(handler.AuthMiddleware)

		r.Get("/api/slime", handler.GetSlime)
		r.Put("/api/slime/name", handler.UpdateName)
		r.Post("/api/pomodoro/start", handler.PomodoroStart)
		r.Post("/api/pomodoro/done", handler.PomodoroComplete)
		r.Post("/api/pomodoro/cancel", handler.PomodoroCancel)
		r.Post("/api/pet", handler.Pet)

		r.Get("/api/logs", handler.GetLogs)
		r.Get("/api/logs/summary", handler.GetLogSummary)

		r.Get("/api/outfits", handler.GetOutfits)
		r.Post("/api/outfits/{id}/equip", handler.EquipOutfit)
		r.Get("/api/look", handler.GetLook)
		r.Put("/api/look", handler.SetLook)

		r.Get("/api/room", handler.GetRoom)
		r.Put("/api/room", handler.UpdateRoom)
		r.Post("/api/feedback", handler.SendFeedback)
		r.Get("/api/admin/feedback", handler.ListFeedback)
		r.Post("/api/admin/feedback/{id}/done", handler.SetFeedbackDone)
	})
	// /api/ の下で道がない・メソッドが合わないときは JSON の 404・405（#330）。API の道をすべて足したあとに置く
	mountAPIFallback(r)

	// フロントエンド静的ファイル配信
	// .webmanifest は Go の標準の MIME 表にないことがあるので登録しておく（ホーム画面に追加するための設定ファイル）
	_ = mime.AddExtensionType(".webmanifest", "application/manifest+json")
	mountStatic(r, "./frontend/dist", "./frontend/try")

	port := os.Getenv("PORT")
	if port == "" {
		port = "8080"
	}
	srv := newServer(":"+port, r)
	ln, err := net.Listen("tcp", srv.Addr)
	if err != nil {
		log.Fatal(err)
	}

	// Render は入れ替え（再デプロイ）のとき SIGTERM を送る。受けたら新しい接続を止め、
	// 処理中のリクエスト（ポモドーロ完了の送信など）の返事が返るまで待ってから閉じる（#226・#323）
	ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGTERM, os.Interrupt)
	defer stop()

	log.Printf("サーバー起動: http://localhost:%s\n", port)
	if err := runServer(ctx, srv, ln, shutdownGrace); err != nil {
		log.Println("閉じるときにエラー:", err)
	}
	if err := db.DB.Close(); err != nil {
		log.Println("DBを閉じるのに失敗:", err)
	}
	log.Println("サーバーを閉じた")
}

// configHandler はフロントエンドに渡す Supabase の設定を返す（認証不要）
func configHandler(w http.ResponseWriter, r *http.Request) {
	handler.WriteJSON(w, http.StatusOK, map[string]string{
		"supabaseUrl": os.Getenv("SUPABASE_URL"),
		"supabaseKey": os.Getenv("SUPABASE_ANON_KEY"),
	})
}

// versionHandler は今動いている版のコミットを返す（認証不要）
func versionHandler(w http.ResponseWriter, r *http.Request) {
	handler.WriteJSON(w, http.StatusOK, map[string]string{"commit": os.Getenv("RENDER_GIT_COMMIT")})
}

// healthHandler は DB まで届くかと、ログインの鍵を持っているかを確かめて返す（認証不要）
func healthHandler(w http.ResponseWriter, r *http.Request) {
	ctx, cancel := context.WithTimeout(r.Context(), 5*time.Second)
	defer cancel()
	var one int
	dbErr := db.DB.QueryRowContext(ctx, "SELECT 1").Scan(&one)
	if dbErr != nil {
		log.Println("health: DBに届かない:", dbErr)
	}
	status, body := healthStatus(dbErr, handler.AuthReady())
	handler.WriteJSON(w, status, map[string]string{"status": body})
}

// healthStatus は health の返事を決める。
//   - DB に届かない → 503 db_unreachable
//   - ログインの鍵がない → 503 auth_keys_missing（#324）。未ログインの 401 は鍵がなくても返るので、
//     本番確認（deploy-check.yml）はこちらで「ログインが動く」ことを確かめる
func healthStatus(dbErr error, authReady bool) (int, string) {
	if dbErr != nil {
		return http.StatusServiceUnavailable, "db_unreachable"
	}
	if !authReady {
		return http.StatusServiceUnavailable, "auth_keys_missing"
	}
	return http.StatusOK, "ok"
}

// newServer は待ち時間の上限つきのサーバーを作る（#226）。
// 上限がないと、ゆっくり少しずつ送ってくる接続（slowloris）につなぎっぱなしにされうる
func newServer(addr string, h http.Handler) *http.Server {
	return &http.Server{
		Addr:              addr,
		Handler:           h,
		ReadHeaderTimeout: 5 * time.Second,
		ReadTimeout:       15 * time.Second,
		WriteTimeout:      30 * time.Second,
		IdleTimeout:       120 * time.Second,
	}
}
