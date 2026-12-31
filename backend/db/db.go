package db

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"os"
	"time"

	"github.com/lib/pq"
)

var DB *sql.DB

// DB への接続の決まり（#310）。Go の初めの設定は「上限なし・いつまでも使い回す」なので、ここで決める。
const (
	// 同時に開く接続の上限。Supabase 無料プランの同時接続の上限（数十〜）より十分小さくし、アクセスが重なっても超えないようにする
	maxOpenConns = 10
	// 使っていないのに開いたままにしておく接続の数。上限の半分あれば、ふだんのアクセスは開き直さずに済む
	maxIdleConns = 5
	// 使われずに5分たった接続は閉じる。Supabase 側（やその前のプール）が先に切った接続を使い回して失敗しないようにする
	connMaxIdleTime = 5 * time.Minute
	// どんなに使われていても30分で開き直す。Supabase の再起動や切り替えのあとも古い接続を持ち続けないようにする
	connMaxLifetime = 30 * time.Minute
)

// 起動時に DB まで届くかの確かめ方（#310）。1回10秒で打ち切り、3回まで試す。
// 一時停止から戻ったばかりの Supabase は最初の1回が遅いことがあるので、1回で諦めない（推測）
var (
	pingTimeout  = 10 * time.Second
	pingAttempts = 3
	pingWait     = 2 * time.Second
)

// 起動時のテーブル作り・移行（createTables・migrate）の上限（#313）。ふだんは数秒。
// 一時停止から戻ったばかりの Supabase でも足りるよう、長めにとる
const setupTimeout = 60 * time.Second

func Init() error {
	dsn := os.Getenv("DATABASE_URL")
	if dsn == "" {
		dsn = "postgres://localhost/pomo_slime?sslmode=disable"
	}
	conn, err := open(dsn)
	if err != nil {
		return err
	}
	DB = conn
	// テーブル作りと移行に上限をつける（#313）。ふだんは数秒で終わるので、詰まったときだけ止まる
	ctx, cancel := context.WithTimeout(context.Background(), setupTimeout)
	defer cancel()
	if err := createTables(ctx); err != nil {
		return err
	}
	return migrate(ctx)
}

// errBadDSN は DATABASE_URL の形が読めないときのエラー（#325）。
// 読めなかった理由（もとのエラー）には URL がパスワードごと入ることがあるので、包まずにこの文言だけを返す
var errBadDSN = errors.New("DATABASE_URL の形が読めない（パスワードなどに # / % 空白 などの記号があるときは、%23 のように書きかえる）")

// connector は DATABASE_URL を、つなぐ前に読む（#325）。
// lib/pq は sql.Open では読まず、はじめてつなぐときに読むので、形の誤りも「DB に届かない」になり、
// しかもそのエラーの文言に URL がパスワードごと入っていた。ここで先に読み、形の誤りは中身を出さずに止める
func connector(dsn string) (*pq.Connector, error) {
	c, err := pq.NewConnector(dsn)
	if err == nil {
		return c, nil
	}
	// lib/pq は PG で始まる環境変数も読む。そちらが原因のときは、URL のせいにしない。
	// その文言に入るのは環境変数の名前だけで、値は入らない
	if _, envErr := pq.NewConnector(""); envErr != nil {
		return nil, fmt.Errorf("DB の設定が読めない: %w", envErr)
	}
	return nil, errBadDSN
}

// open は接続の決まりを入れて開き、DB まで届くかを確かめる。届かなければ閉じてエラーを返す
func open(dsn string) (*sql.DB, error) {
	c, err := connector(dsn)
	if err != nil {
		return nil, err
	}
	conn := sql.OpenDB(c)
	conn.SetMaxOpenConns(maxOpenConns)
	conn.SetMaxIdleConns(maxIdleConns)
	conn.SetConnMaxIdleTime(connMaxIdleTime)
	conn.SetConnMaxLifetime(connMaxLifetime)
	if err := ping(conn); err != nil {
		conn.Close()
		return nil, err
	}
	return conn, nil
}

// ping は DB まで実際に届くかを確かめる。sql.Open はつながないので、
// DATABASE_URL が間違っていても、ここで分かることばにして返す
func ping(conn *sql.DB) error {
	var err error
	for i := 1; i <= pingAttempts; i++ {
		ctx, cancel := context.WithTimeout(context.Background(), pingTimeout)
		err = conn.PingContext(ctx)
		cancel()
		if err == nil {
			return nil
		}
		if i < pingAttempts {
			time.Sleep(pingWait)
		}
	}
	return fmt.Errorf("DB に届かない（%d回試した。DATABASE_URL と Supabase が一時停止していないかを確かめる）: %w", pingAttempts, err)
}

// 起動時の移行（migrate）で、表に手を入れる1文ごとの決まり（#329）。
// ALTER TABLE や CREATE INDEX は、列や索引がもうあっても表全体のロックを取りにいく。
// 長く開いたままのトランザクションがあると、そのロックの待ちの後ろにふだんの読み書きが全部並んで止まる。
// そこで、足りないものだけを流し、1回の待ちは3秒までにして、取れなければ間をおいて流し直す
var (
	ddlLockTimeout = 3 * time.Second
	ddlAttempts    = 5
	ddlWait        = 2 * time.Second
)

// 足す列（#329 で表にした。もとは ALTER TABLE ... ADD COLUMN IF NOT EXISTS を毎回流していた）。
// 列を足すだけで、既存のデータは変えない。ここに足すと、無い DB にだけ足される
var migrateColumns = []struct{ table, name, def string }{
	// もとはミニゲームのごほうびの間をあける時刻。ミニゲームは 2026-12-24 にやめ、いまはどこからも読み書きしない（#305）。
	// 本番の DB に列が残っているので、落とすかは持ち主が決める。それまで、新しい DB にも同じ列を作っておく
	{"slimes", "last_minigame_at", "TIMESTAMPTZ"},
	// 進行中のポモドーロ（サーバーが開始時刻と設定時間を覚えておき、完了時に経過を確かめる）
	{"slimes", "pomodoro_started_at", "TIMESTAMPTZ"},
	{"slimes", "pomodoro_planned_min", "INTEGER"},
	// 連続ポモドーロの回数（休憩後すぐ次を始めると+1、間が空くと1に戻る）
	{"slimes", "pomodoro_streak", "INTEGER NOT NULL DEFAULT 0"},
	// 空腹度は「hunger_updated_at 時点の値」として持ち、読むときに経過時間ぶん減らす。
	// 既存の行は追加した瞬間の時刻で初期化される（今の値はそのまま残る）
	{"slimes", "hunger_updated_at", "TIMESTAMPTZ NOT NULL DEFAULT NOW()"},
	// 世話（2026-12-24 23時の見直し、docs/VISION.md）
	// 今回の集中でする世話（始めるときに選ぶ）: food / play / train
	{"slimes", "pomodoro_care", "TEXT"},
	// ごきげん（あそぶで増え、時間で減る）。おなか（hunger）と同じく「更新時点の値」で持つ
	{"slimes", "mood", "INTEGER NOT NULL DEFAULT 70"},
	{"slimes", "mood_updated_at", "TIMESTAMPTZ NOT NULL DEFAULT NOW()"},
	// 体つき（0=ひきしまる〜100=ぽっちゃり）。食べすぎで増え、トレーニングで減る
	{"slimes", "weight", "INTEGER NOT NULL DEFAULT 50"},
	// これまでにした世話の回数（育ち方のもと）
	{"slimes", "care_food", "INTEGER NOT NULL DEFAULT 0"},
	{"slimes", "care_play", "INTEGER NOT NULL DEFAULT 0"},
	{"slimes", "care_train", "INTEGER NOT NULL DEFAULT 0"},
	// 休憩中に触れ合った回数（集中を終えるたびに0に戻る）
	{"slimes", "pets_since_done", "INTEGER NOT NULL DEFAULT 0"},
	// 記録にも、その回にした世話を残す
	{"pomodoro_logs", "care", "TEXT"},
	// ずかん（#118）: これまでに見た姿。端末ごとではなくアカウントに残す
	{"slimes", "seen_forms", "TEXT[] NOT NULL DEFAULT '{}'"},
	// おきゃくさん（#136）: これまでに会ったおきゃくさん
	{"slimes", "seen_guests", "TEXT[] NOT NULL DEFAULT '{}'"},
	// 見た目（#121）: からだの色・頭の星の色・あたまを別々に選ぶ。値は outfits の id（星とあたまは0で「なし／もとのまま」）。
	// NULL のあいだは、これまで着ていた着せ替え（user_outfits.equipped）から決める
	{"slimes", "look_body", "INTEGER"},
	{"slimes", "look_star", "INTEGER"},
	{"slimes", "look_hat", "INTEGER"},
	// 解放に数える集中の分（#265）。25分で1回分。NULL のあいだは「それまでの回数×25分」として数える
	// （model.focusMinSQL）。列を足すだけで、既存の行は書き換えない
	{"slimes", "focus_min", "INTEGER"},
}

// 足す索引。名前で有るかを見て、無いときだけ作る
var migrateIndexes = []struct{ table, name, cols string }{
	// 記録の索引（#231）。スライムを開くたびに「その人の最新の記録」「今日の回数」「直近7日」を引くので、
	// 人ごと・新しい順に並べておく
	{"pomodoro_logs", "pomodoro_logs_user_time", "(user_id, completed_at DESC)"},
	// ひとこと送る（#154）の、人ごと・時刻順の索引
	{"feedback", "feedback_user_time", "(user_id, created_at)"},
}

// 足す制約。CREATE TABLE IF NOT EXISTS では既存の表に付かないので、ここで足す
var migrateConstraints = []struct{ table, name, def string }{
	// コインは非負（防御の最終ライン）
	{"slimes", "slimes_coins_nonneg", "CHECK (coins >= 0)"},
	// 空腹度は 0..100
	{"slimes", "slimes_hunger_range", "CHECK (hunger >= 0 AND hunger <= 100)"},
}

// migrate は既存テーブルに、足りない列・索引・制約だけを足す（#329）。
// 有るかどうかは表のロックを取らない一覧（information_schema・pg_indexes・pg_constraint）で見るので、
// ぜんぶそろった DB では、表のロックを1つも取らずに終わる
func migrate(ctx context.Context) error {
	stmts, err := missingDDL(ctx)
	if err != nil {
		return err
	}
	for _, s := range stmts {
		if err := execDDL(ctx, s); err != nil {
			return err
		}
	}
	return nil
}

// missingDDL は、足りないものを足す文を、上の表の順に返す。何も足りなければ空
func missingDDL(ctx context.Context) ([]string, error) {
	have := map[string]bool{}
	read := func(query string) error {
		rows, err := DB.QueryContext(ctx, query)
		if err != nil {
			return err
		}
		defer rows.Close()
		for rows.Next() {
			var key string
			if err := rows.Scan(&key); err != nil {
				return err
			}
			have[key] = true
		}
		return rows.Err()
	}
	if err := read(`SELECT 'col:' || table_name || '.' || column_name FROM information_schema.columns WHERE table_schema = current_schema()`); err != nil {
		return nil, fmt.Errorf("今ある列を読めない: %w", err)
	}
	if err := read(`SELECT 'idx:' || indexname FROM pg_indexes WHERE schemaname = current_schema()`); err != nil {
		return nil, fmt.Errorf("今ある索引を読めない: %w", err)
	}
	if err := read(`SELECT 'con:' || c.conname FROM pg_constraint c JOIN pg_namespace n ON n.oid = c.connamespace WHERE n.nspname = current_schema()`); err != nil {
		return nil, fmt.Errorf("今ある制約を読めない: %w", err)
	}

	var stmts []string
	for _, c := range migrateColumns {
		if !have["col:"+c.table+"."+c.name] {
			// IF NOT EXISTS は残す。2台が同時に起動して、両方が「無い」と見たときのため
			stmts = append(stmts, fmt.Sprintf("ALTER TABLE %s ADD COLUMN IF NOT EXISTS %s %s", c.table, c.name, c.def))
		}
	}
	for _, i := range migrateIndexes {
		if !have["idx:"+i.name] {
			stmts = append(stmts, fmt.Sprintf("CREATE INDEX IF NOT EXISTS %s ON %s %s", i.name, i.table, i.cols))
		}
	}
	for _, c := range migrateConstraints {
		if !have["con:"+c.name] {
			// 同時に起動したときの二重の追加（duplicate_object）は無視する
			stmts = append(stmts, fmt.Sprintf(`DO $$ BEGIN
				ALTER TABLE %s ADD CONSTRAINT %s %s;
			EXCEPTION WHEN duplicate_object THEN NULL;
			END $$`, c.table, c.name, c.def))
		}
	}
	return stmts, nil
}

// execDDL は表に手を入れる1文を、ロックの待ちを ddlLockTimeout までにして流す（#329）。
// 待ちきれなければ（lock_not_available）、ddlWait おいて ddlAttempts 回まで流し直す。
// 待つのは短いので、そのあいだ後ろに並んだふだんの読み書きも、その分だけ待てば進む
func execDDL(ctx context.Context, stmt string) error {
	var err error
	for i := 1; i <= ddlAttempts; i++ {
		err = execDDLOnce(ctx, stmt)
		if err == nil || !isLockTimeout(err) {
			return err
		}
		if i < ddlAttempts {
			select {
			case <-ctx.Done():
				return ctx.Err()
			case <-time.After(ddlWait):
			}
		}
	}
	return fmt.Errorf("表のロックが取れない（%d回、1回%vまで待った。長く開いたままのトランザクションがないかを確かめる）: %w", ddlAttempts, ddlLockTimeout, err)
}

func execDDLOnce(ctx context.Context, stmt string) error {
	tx, err := DB.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	// SET LOCAL と同じで、このトランザクションの中だけ効く
	if _, err := tx.ExecContext(ctx, `SELECT set_config('lock_timeout', $1, true)`, fmt.Sprintf("%dms", ddlLockTimeout.Milliseconds())); err != nil {
		return err
	}
	if _, err := tx.ExecContext(ctx, stmt); err != nil {
		return err
	}
	return tx.Commit()
}

// isLockTimeout は、lock_timeout で待ちを打ち切られたエラーか（SQLSTATE 55P03 lock_not_available）
func isLockTimeout(err error) bool {
	var pqErr *pq.Error
	return errors.As(err, &pqErr) && pqErr.Code == "55P03"
}

func createTables(ctx context.Context) error {
	_, err := DB.ExecContext(ctx, `
		CREATE TABLE IF NOT EXISTS slimes (
			user_id TEXT PRIMARY KEY,
			name TEXT NOT NULL DEFAULT 'スライムちゃん',
			hunger INTEGER NOT NULL DEFAULT 80,
			coins INTEGER NOT NULL DEFAULT 0,
			pomodoro_count INTEGER NOT NULL DEFAULT 0,
			happiness_bonus INTEGER NOT NULL DEFAULT 0,
			updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
		);

		CREATE TABLE IF NOT EXISTS pomodoro_logs (
			id SERIAL PRIMARY KEY,
			user_id TEXT NOT NULL,
			duration_min INTEGER NOT NULL,
			coins_earned INTEGER NOT NULL,
			completed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
		);

		CREATE TABLE IF NOT EXISTS outfits (
			id INTEGER PRIMARY KEY,
			name TEXT NOT NULL,
			description TEXT NOT NULL DEFAULT '',
			cost INTEGER NOT NULL DEFAULT 0,
			body_color TEXT NOT NULL DEFAULT '',
			hat_type TEXT NOT NULL DEFAULT 'none'
		);

		CREATE TABLE IF NOT EXISTS user_outfits (
			user_id TEXT NOT NULL,
			outfit_id INTEGER NOT NULL REFERENCES outfits(id),
			equipped BOOLEAN NOT NULL DEFAULT FALSE,
			PRIMARY KEY (user_id, outfit_id)
		);

		CREATE TABLE IF NOT EXISTS furniture_catalog (
			id INTEGER PRIMARY KEY,
			name TEXT NOT NULL,
			emoji TEXT NOT NULL,
			cost INTEGER NOT NULL DEFAULT 0,
			happiness_bonus INTEGER NOT NULL DEFAULT 0,
			floor_only BOOLEAN NOT NULL DEFAULT FALSE,
			default_x REAL NOT NULL DEFAULT 50,
			default_y REAL NOT NULL DEFAULT 75,
			default_w REAL NOT NULL DEFAULT 10,
			default_h REAL NOT NULL DEFAULT 10
		);

		CREATE TABLE IF NOT EXISTS user_furniture (
			user_id TEXT NOT NULL,
			furniture_id INTEGER NOT NULL REFERENCES furniture_catalog(id),
			equipped BOOLEAN NOT NULL DEFAULT FALSE,
			x REAL NOT NULL DEFAULT 50,
			y REAL NOT NULL DEFAULT 75,
			w REAL NOT NULL DEFAULT 10,
			h REAL NOT NULL DEFAULT 10,
			PRIMARY KEY (user_id, furniture_id)
		);

		CREATE TABLE IF NOT EXISTS room_settings (
			user_id TEXT PRIMARY KEY,
			theme TEXT NOT NULL DEFAULT 'warm'
		);

		-- ひとこと送る（#154）: アプリの中から届いた感想・不具合
		CREATE TABLE IF NOT EXISTS feedback (
			id BIGSERIAL PRIMARY KEY,
			user_id TEXT NOT NULL,
			kind TEXT NOT NULL,
			message TEXT NOT NULL,
			page TEXT NOT NULL DEFAULT '',
			user_agent TEXT NOT NULL DEFAULT '',
			done BOOLEAN NOT NULL DEFAULT FALSE,
			created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
		);
		-- 索引 feedback_user_time は migrate が、無いときだけ作る（#329）
	`)
	if err != nil {
		return err
	}
	return seedCatalog(ctx)
}

func seedCatalog(ctx context.Context) error {
	_, err := DB.ExecContext(ctx, `
		INSERT INTO outfits (id, name, description, cost, body_color, hat_type) VALUES
		(1, 'デフォルト',   'みどりのスライム',      0, '#4ade80', 'none'),
		(2, 'ブルーベリー', 'すずしげなあおいろ',    80, '#60a5fa', 'none'),
		(3, 'サンゴ',       'あたたかなピンク',      80, '#fb7185', 'none'),
		(4, 'ラベンダー',   'やさしいむらさき',      80, '#c084fc', 'none'),
		(5, 'おうじさま',   'きんのおうかん',       150, '#fbbf24', 'crown'),
		(6, 'サンタ',       'あかいぼうし',         150, '#ef4444', 'santa'),
		(7, 'うちゅうじん', 'ぎんいろのヘルメット',  200, '#94a3b8', 'helmet'),
		-- #124 で追加（コインでは買えない。集中した回数で解放される）
		(8,  'リボン',   'ももいろのリボン',   0, '#f9a8d4', 'ribbon'),
		(9,  'ふたば',   'わかばいろのふたば', 0, '#a3e635', 'leaf'),
		(10, 'ねこみみ', 'オレンジのねこみみ', 0, '#fb923c', 'catears')
		ON CONFLICT DO NOTHING;

		INSERT INTO furniture_catalog (id, name, emoji, cost, happiness_bonus, floor_only, default_x, default_y, default_w, default_h) VALUES
		(1, '木の机',         '🪵', 100, 2, FALSE, 24, 55, 16, 12),
		(2, '本棚',           '📚', 120, 3, TRUE,   5, 50,  9, 16),
		(3, 'カーテン',       '🪟',  80, 2, FALSE,  3,  5,  6, 55),
		(4, 'ラグ',           '🟫',  60, 1, TRUE,  27, 76, 38,  5),
		(5, 'スタンドライト', '💡',  90, 3, TRUE,  75, 53,  5, 14),
		(6, '観葉植物',       '🪴',  70, 4, TRUE,  82, 58,  7, 12),
		(7, 'ぬいぐるみ',     '🧸', 110, 5, TRUE,  52, 62,  7,  8)
		ON CONFLICT DO NOTHING;
	`)
	return err
}
