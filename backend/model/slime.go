package model

import (
	"context"
	"database/sql"
	"errors"
	"pomodoro-slime/db"
	"slices"
	"strconv"
	"strings"
	"time"
)

// ErrNotStarted はポモドーロを開始していない（または時間が足りない）のに完了を請求したことを表す。
var ErrNotStarted = errors.New("pomodoro not started")

// ErrTooEarly は設定時間がまだ経っていないのに完了を請求したことを表す。
var ErrTooEarly = errors.New("pomodoro too early")

// pomodoroGrace は端末とサーバーの時計のずれ・通信の遅れとして許す誤差。
const pomodoroGrace = 30 * time.Second

// ClampDuration は作業時間を 5〜60 分に収める（フロントの設定範囲と同じ）。
func ClampDuration(min int) int {
	if min < 5 {
		return 5
	}
	if min > 60 {
		return 60
	}
	return min
}

// effectiveHungerSQL は「保存時点の空腹度から、経過時間ぶん減らした今の値」を求めるSQL式。
// 定期的に全員分を書き換える代わりに、読むたびにこの式で計算する。
// 1728秒（28.8分）で1減る（＝2日で100→0、1日で50）。フロントの lib/hunger.ts と揃えている。
// 2026-12-24 の見直しで、5分で2減る（約4時間で0）から変えた。以前は一晩寝るだけで必ず弱っていて、
// 「サボったら弱る」ではなく「寝たら弱る」になっていたため。1日に25分×2回集中すれば保てる。
const effectiveHungerSQL = `GREATEST(0, hunger - FLOOR(EXTRACT(EPOCH FROM NOW() - hunger_updated_at) / 1728)::int)`

// focusFeed は集中を終えたときに元気が増える量。集中した分（分）だけ元気になる（25分なら+25）
func focusFeed(durationMin int) int {
	return ClampDuration(durationMin)
}

type Slime struct {
	ID             string      `json:"id"`
	Name           string      `json:"name"`
	Hunger         int         `json:"hunger"` // 取得した時点（UpdatedAt）の空腹度
	Coins          int         `json:"coins"`
	PomodoroCount  int         `json:"pomodoroCount"` // 累計の完了回数
	TodayCount     int         `json:"todayCount"`    // 今日（日本時間）の完了回数（表示用）
	TodayMin       int         `json:"todayMin"`      // 今日（日本時間）に集中した分。おきゃくさんはこれで決まる（#265）
	FocusMin       int         `json:"focusMin"`      // 家具・着せ替え・テーマの解放に数える、これまでの集中の分（#265、focusMinSQL）
	Streak         int         `json:"streak"`        // 今続いている連続回数（途切れていれば0）
	HappinessBonus int         `json:"happinessBonus"`
	UpdatedAt      time.Time   `json:"updatedAt"` // Hunger を計算した時刻。フロントはここからの経過で減り方を見積もる
	Status         string      `json:"status"`
	Unlocks        Unlocks     `json:"unlocks"`          // 集中した量（25分で1回分）で解放された家具・着せ替え・テーマ
	Mood           int         `json:"mood"`             // ごきげん（UpdatedAt 時点）
	Weight         int         `json:"weight"`           // 体つき 0=ひきしまる〜100=ぽっちゃり
	Form           string      `json:"form"`             // 今見えている姿（calcForm）。おなか・ごきげんが空っぽに近いと、その様子
	Growth         string      `json:"growth"`           // 育ちの姿（#139）。直近7日間の世話で決まる
	Week           CareCount   `json:"week"`             // 直近7日間の世話の点数（1分あたり 今日=7点…6日前=1点）。育ちのもと
	WeekMin        CareCount   `json:"weekMin"`          // 直近7日間の世話の分（重みなし）。明日の点数＝Week−WeekMin（#137・#265）
	Care           CareCount   `json:"care"`             // これまでにした世話の回数
	LastCare       string      `json:"lastCare"`         // 前回選んだ世話（次も最初からこれを選んでおく）
	PetsLeft       int         `json:"petsLeft"`         // 今の休憩で、あと何回触れ合えるか（休憩中でなければ0）
	Result         *CareResult `json:"result,omitempty"` // 集中を終えた直後だけ: した世話と変化
	SeenForms      []string    `json:"seenForms"`        // ずかん（#118）: これまでに見た姿。今の姿も含む
	Guest          string      `json:"guest"`            // 今日来ているおきゃくさん（#136）。今日の集中が GuestMinutes 分に届いていなければ空
	SeenGuests     []string    `json:"seenGuests"`       // これまでに会ったおきゃくさん（ずかんに残る）
	LastDoneAt     *time.Time  `json:"lastDoneAt"`       // 最後に集中を終えた時刻（まだなければ null）。久しぶりに開いたときの「おかえり」に使う（#106）
	// 進行中の集中の開始時刻と予定の分数（#242）。進行中でなければ null。
	// 別の端末で「はじめる」を押すと開始が上書きされ、こちらの回が数えられなくなるので、
	// フロントはこれを見て「ほかの画面で集中しています」と確かめる
	PomodoroStartedAt  *time.Time `json:"pomodoroStartedAt"`
	PomodoroPlannedMin *int       `json:"pomodoroPlannedMin"`
}

type CareCount struct {
	Food  int `json:"food"`
	Play  int `json:"play"`
	Train int `json:"train"`
}

// GetOrCreateSlime はスライムを返す。まだいない人（初回ログイン）にだけ作ってから返す。
// 画面は開いているあいだ1分ごとに取り直すので、先に読み、行がないときだけ INSERT を流す（#332）。
// 作るのは「スライム」と「最初の着せ替え（id=1）」の2行で、片方だけ入って残らないよう1つのトランザクションにする。
// ON CONFLICT DO NOTHING は残す。初めての人が2つの画面で同時に開いても、どちらもエラーにならないように
func GetOrCreateSlime(ctx context.Context, userID string) (*Slime, error) {
	s, err := GetSlime(ctx, userID)
	if !errors.Is(err, sql.ErrNoRows) {
		return s, err
	}
	if err := createSlime(ctx, userID); err != nil {
		return nil, err
	}
	return GetSlime(ctx, userID)
}

// createSlime は初めての人のスライムとデフォルト衣装（id=1）を作る
func createSlime(ctx context.Context, userID string) error {
	tx, err := db.DB.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if _, err := tx.ExecContext(ctx, `
		INSERT INTO slimes (user_id) VALUES ($1)
		ON CONFLICT DO NOTHING
	`, userID); err != nil {
		return err
	}
	if _, err := tx.ExecContext(ctx, `
		INSERT INTO user_outfits (user_id, outfit_id, equipped) VALUES ($1, 1, TRUE)
		ON CONFLICT DO NOTHING
	`, userID); err != nil {
		return err
	}
	return tx.Commit()
}

// lastDoneSQL は、最後に集中を終えた時刻を1回だけ引く（GetSlime の FROM に LATERAL で付ける、#231）。
// 休憩中かどうか・連続が続いているか・最後の完了時刻の3か所で使う
const lastDoneSQL = `LEFT JOIN LATERAL (
	SELECT MAX(completed_at) AS last_done FROM pomodoro_logs l WHERE l.user_id = s.user_id
) ld ON TRUE`

// focusMinSQL は、解放に数える集中の分（slimes の行で使う）。
// focus_min が NULL の人（#265 より前からの人）は、それまでの回数を1回25分として数えたところから始める。
// 以前の数え方で解放されていたものが、数え方を変えたとたんに消えないようにするため（記録は書き換えない）
const focusMinSQL = `COALESCE(focus_min, pomodoro_count * 25)`

// unlockUnits は解放に数える「回分」（25分で1回分）
func unlockUnits(focusMin int) int { return focusMin / focusUnitMin }

// todaySQL は、今日（日本時間）の回数と分を1回で引く（GetSlime の FROM に LATERAL で付ける）
const todaySQL = `LEFT JOIN LATERAL (
	SELECT COUNT(*) AS t_count, COALESCE(SUM(` + sessionMinSQL + `), 0) AS t_min
	FROM pomodoro_logs l WHERE l.user_id = s.user_id
		AND l.completed_at >= date_trunc('day', NOW() AT TIME ZONE 'Asia/Tokyo') AT TIME ZONE 'Asia/Tokyo'
) td ON TRUE`

func GetSlime(ctx context.Context, userID string) (*Slime, error) {
	row := db.DB.QueryRowContext(ctx, `
		SELECT user_id, name, `+effectiveHungerSQL+`, coins, pomodoro_count, happiness_bonus, NOW(),
			`+moodSQL+`, weight, care_food, care_play, care_train,
			COALESCE((SELECT care FROM pomodoro_logs l WHERE l.user_id = s.user_id AND care IS NOT NULL ORDER BY completed_at DESC LIMIT 1), 'food'),
			-- 集中を終えてから petWindowMin 分の間で、次の集中を始めていないときだけ触れ合える（#328）
			CASE WHEN ld.last_done >= NOW() - make_interval(mins => `+petWindowSQL+`) AND s.pomodoro_started_at IS NULL
				THEN GREATEST(0, `+petLimitSQL+` - pets_since_done) ELSE 0 END,
			td.t_count, td.t_min, `+focusMinSQL+`,
			-- 最後の完了から間が空いていれば連続は途切れている。
			-- 進行中の回は、その開始が最後の完了から streakGap 以内のときだけ前の数を出す（終えたときの nextStreak と同じ区切り、#334）
			CASE WHEN ld.last_done >= NOW() - make_interval(mins => `+streakGapSQL+`)
					OR s.pomodoro_started_at <= ld.last_done + make_interval(mins => `+streakGapSQL+`)
				THEN pomodoro_streak ELSE 0 END,
			ld.last_done,
			array_to_string(seen_forms, ','), array_to_string(seen_guests, ','),
			g.g_food, g.g_play, g.g_train, g.m_food, g.m_play, g.m_train,
			s.pomodoro_started_at, s.pomodoro_planned_min
		FROM slimes s `+lastDoneSQL+` `+growthSQL+` `+todaySQL+` WHERE s.user_id = $1
	`, userID)
	s := &Slime{}
	var seen, seenGuests string
	var startedAt sql.NullTime
	var plannedMin sql.NullInt64
	if err := row.Scan(&s.ID, &s.Name, &s.Hunger, &s.Coins, &s.PomodoroCount, &s.HappinessBonus, &s.UpdatedAt,
		&s.Mood, &s.Weight, &s.Care.Food, &s.Care.Play, &s.Care.Train, &s.LastCare, &s.PetsLeft,
		&s.TodayCount, &s.TodayMin, &s.FocusMin, &s.Streak, &s.LastDoneAt, &seen, &seenGuests, &s.Week.Food, &s.Week.Play, &s.Week.Train,
		&s.WeekMin.Food, &s.WeekMin.Play, &s.WeekMin.Train, &startedAt, &plannedMin); err != nil {
		return nil, err
	}
	s.PomodoroStartedAt, s.PomodoroPlannedMin = inProgress(startedAt, plannedMin)
	s.Status = calcStatus(s.Hunger)
	s.Unlocks = unlocksFor(unlockUnits(s.FocusMin))
	s.Growth = calcGrowth(s.Week.Food, s.Week.Play, s.Week.Train)
	s.Form = calcForm(s.Hunger, s.Mood, s.Growth)
	s.SeenForms = splitSeen(seen)
	if !slices.Contains(s.SeenForms, s.Form) {
		// 今の姿を初めて見た。同時に開いていても二重に入らないよう、まだないときだけ足す
		if _, err := db.DB.ExecContext(ctx, `UPDATE slimes SET seen_forms = array_append(seen_forms, $2)
			WHERE user_id = $1 AND NOT ($2 = ANY(seen_forms))`, userID, s.Form); err != nil {
			return nil, err
		}
		s.SeenForms = append(s.SeenForms, s.Form)
	}
	s.SeenGuests = splitSeen(seenGuests)
	// 日付は DB の時計（UpdatedAt は上の SQL の NOW()）で決める。「今日」の分（todaySQL）と同じ時計にそろえ、
	// サーバーの時計がずれていても、前の日の分で次の日のおきゃくさんが出ないようにする（#343）
	s.Guest = guestFor(userID, s.UpdatedAt, s.TodayMin)
	if s.Guest != "" && !slices.Contains(s.SeenGuests, s.Guest) {
		if _, err := db.DB.ExecContext(ctx, `UPDATE slimes SET seen_guests = array_append(seen_guests, $2)
			WHERE user_id = $1 AND NOT ($2 = ANY(seen_guests))`, userID, s.Guest); err != nil {
			return nil, err
		}
		s.SeenGuests = append(s.SeenGuests, s.Guest)
	}
	return s, nil
}

// splitSeen はDBの「a,b,c」を姿の一覧にする（空なら空の一覧。JSONで null にしない）
func splitSeen(v string) []string {
	if v == "" {
		return []string{}
	}
	return strings.Split(v, ",")
}

func UpdateName(ctx context.Context, userID, name string) (*Slime, error) {
	if _, err := db.DB.ExecContext(ctx, `UPDATE slimes SET name = $1, updated_at = NOW() WHERE user_id = $2`, name, userID); err != nil {
		return nil, err
	}
	return GetSlime(ctx, userID)
}

// streakGap は「連続」とみなす、前回の完了から次の開始までの最大の間。
// 5分休憩＋少しの余裕。これより空いたら連続は1からやり直し。
const streakGap = 30 * time.Minute

// streakGapSQL は GetSlime の SQL に埋める streakGap の分（表示と終えたときの計算で区切りをそろえる、#334）
var streakGapSQL = strconv.Itoa(int(streakGap / time.Minute))

// nextStreak は今回のポモドーロが何回目の連続かを返す純粋関数。
// lastCompleted は前回の完了時刻（なければゼロ値）、startedAt は今回の開始時刻。
func nextStreak(prevStreak int, lastCompleted, startedAt time.Time) int {
	if lastCompleted.IsZero() || startedAt.Sub(lastCompleted) > streakGap {
		return 1
	}
	return prevStreak + 1
}

// streakBonus は連続回数による基本コインの上乗せ。2回目から+2ずつ、最大+10。
func streakBonus(streak int) int {
	b := (streak - 1) * 2
	if b < 0 {
		return 0
	}
	if b > 10 {
		return 10
	}
	return b
}

// pomodoroReward は報酬コインを算出する純粋関数。
// 報酬に効く streak / happinessBonus はサーバー保持の値を渡すこと。
// 以前は累計回数（一度もリセットされない）で基本コインが増えていたため、
// 画面の「3回以上続けるとボーナス」と実際の計算が一致していなかった。
func pomodoroReward(streak, durationMin, happinessBonus int) int {
	base := 10 + streakBonus(streak)
	deviation := durationMin - 25
	if deviation < 0 {
		deviation = -deviation
	}
	penaltyPct := deviation * 4
	if penaltyPct > 80 {
		penaltyPct = 80
	}
	coins := base * (100 - penaltyPct) / 100
	if coins < 1 {
		coins = 1
	}
	if happinessBonus > 0 {
		coins = coins + (coins*happinessBonus)/20
	}
	return coins
}

// StartPomodoro はポモドーロの開始をサーバーに記録する。
// 完了の請求はこの記録から設定時間が経っていないと通らない。
// すでに進行中でも上書きする（リセットしてやり直したときなど）。
func StartPomodoro(ctx context.Context, userID string, durationMin int, care string) (time.Time, int, error) {
	durationMin = ClampDuration(durationMin)
	if care == "" {
		care = CareFood
	}
	if !validCare(care) {
		return time.Time{}, 0, ErrUnknownCare
	}
	var startedAt time.Time
	err := db.DB.QueryRowContext(ctx, `
		UPDATE slimes SET pomodoro_started_at = NOW(), pomodoro_planned_min = $1, pomodoro_care = $3
		WHERE user_id = $2
		RETURNING pomodoro_started_at
	`, durationMin, userID, care).Scan(&startedAt)
	return startedAt, durationMin, err
}

// CancelPomodoro は、途中でやめた（リセットした）回の開始の記録を消す（#328）。
// 消さないと、やめた回が進行中のまま残り、休憩の残り時間に触れ合えない（Pet は進行中の回があれば断る）。
// startedAt は、このブラウザで始めた回の開始時刻（POST /api/pomodoro/start の返事）。
// サーバーの開始がそれと同じときだけ消す。ほかの端末で始めなおした回を、古い画面のリセットで消さないため
func CancelPomodoro(ctx context.Context, userID string, startedAt time.Time) (*Slime, error) {
	if _, err := db.DB.ExecContext(ctx, `
		UPDATE slimes SET pomodoro_started_at = NULL, pomodoro_planned_min = NULL, pomodoro_care = NULL
		WHERE user_id = $1 AND pomodoro_started_at = $2
	`, userID, startedAt); err != nil {
		return nil, err
	}
	// スライムの行がない人は、ここで sql.ErrNoRows（404 not_found）になる
	return GetSlime(ctx, userID)
}

// inProgress は、進行中の集中の開始時刻と予定の分数を返す純粋関数（#242）。
// どちらかが欠けていれば、進行中ではないとして両方 nil にする
func inProgress(startedAt sql.NullTime, plannedMin sql.NullInt64) (*time.Time, *int) {
	if !startedAt.Valid || !plannedMin.Valid {
		return nil, nil
	}
	t := startedAt.Time
	m := int(plannedMin.Int64)
	return &t, &m
}

// canComplete は「開始済みで、設定時間が経っている」かを判定する純粋関数。
// 一時停止した分だけ実際の経過は長くなるので、長い分には問題ない。
func canComplete(startedAt sql.NullTime, plannedMin sql.NullInt64, now time.Time) error {
	if !startedAt.Valid || !plannedMin.Valid {
		return ErrNotStarted
	}
	need := time.Duration(plannedMin.Int64)*time.Minute - pomodoroGrace
	if now.Sub(startedAt.Time) < need {
		return ErrTooEarly
	}
	return nil
}

// AddPomodoroCoins はポモドーロ完了報酬を付与する。
// 報酬計算に使う pomodoro_count / happiness_bonus はサーバー保持の値のみを信用し、
// レートリミット判定・コイン加算・ログ挿入を1トランザクションで原子的に行う。
func AddPomodoroCoins(ctx context.Context, userID string) (*Slime, error) {
	tx, err := db.DB.BeginTx(ctx, nil)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()

	// 報酬に効く数値・開始記録はクライアントではなくサーバーのslimesから取得する。
	// FOR UPDATE でこのユーザーの行をロックし、同じユーザーの同時リクエストを直列化する。
	// （ロックなしだと、2リクエストが同時に判定を通り、二重に付与される）
	var prevStreak, happinessBonus, hunger, mood, weight int
	var startedAt sql.NullTime
	var now time.Time
	var plannedMin sql.NullInt64
	var care sql.NullString
	if err := tx.QueryRowContext(ctx, `
		SELECT pomodoro_streak, happiness_bonus, pomodoro_started_at, pomodoro_planned_min, pomodoro_care,
			`+effectiveHungerSQL+`, `+moodSQL+`, weight, NOW()
		FROM slimes WHERE user_id = $1 FOR UPDATE
	`, userID).Scan(&prevStreak, &happinessBonus, &startedAt, &plannedMin, &care, &hunger, &mood, &weight, &now); err != nil {
		return nil, err
	}

	// 開始済みで、設定時間が実際に経っているときだけ報酬を出す。
	// 以前は「前回から15分空いていればOK」だけだったので、タイマーを回さずAPIを叩くだけで稼げた。
	// 開始は DB の時計（StartPomodoro の NOW()）で記録しているので、今の時刻も DB の時計で比べる。
	// サーバーの時計（time.Now()）と比べると、2つのずれの分だけ判定がずれていた（#343）
	if err := canComplete(startedAt, plannedMin, now); err != nil {
		return nil, err
	}
	durationMin := int(plannedMin.Int64)

	// 前回の完了時刻から、今回が何回目の連続かを決める
	var lastCompleted sql.NullTime
	if err := tx.QueryRowContext(ctx, `
		SELECT MAX(completed_at) FROM pomodoro_logs WHERE user_id = $1
	`, userID).Scan(&lastCompleted); err != nil {
		return nil, err
	}
	streak := nextStreak(prevStreak, lastCompleted.Time, startedAt.Time)

	coins := pomodoroReward(streak, durationMin, happinessBonus)

	// 選んでいた世話をする（2026-12-24 23時の見直し）。以前の版の画面から始めた回は、ごはんにする
	careKind := care.String
	if !validCare(careKind) {
		careKind = CareFood
	}
	nh, nm, nw := applyCare(careKind, hunger, mood, weight, focusFeed(durationMin))
	result := &CareResult{Care: careKind, Hunger: nh - hunger, Mood: nm - mood, Weight: nw - weight}

	if _, err := tx.ExecContext(ctx, `
		UPDATE slimes SET coins = coins + $1, pomodoro_count = pomodoro_count + 1, pomodoro_streak = $2,
			pomodoro_started_at = NULL, pomodoro_planned_min = NULL, pomodoro_care = NULL, updated_at = NOW(),
			hunger = $4, hunger_updated_at = NOW(), mood = $5, mood_updated_at = NOW(), weight = $6,
			care_food  = care_food  + CASE WHEN $7 = 'food'  THEN 1 ELSE 0 END,
			care_play  = care_play  + CASE WHEN $7 = 'play'  THEN 1 ELSE 0 END,
			care_train = care_train + CASE WHEN $7 = 'train' THEN 1 ELSE 0 END,
			pets_since_done = 0,
			focus_min = `+focusMinSQL+` + $8
		WHERE user_id = $3
	`, coins, streak, userID, nh, nm, nw, careKind, ClampDuration(durationMin)); err != nil {
		return nil, err
	}
	if _, err := tx.ExecContext(ctx, `
		INSERT INTO pomodoro_logs (user_id, duration_min, coins_earned, care) VALUES ($1, $2, $3, $4)
	`, userID, durationMin, coins, careKind); err != nil {
		return nil, err
	}
	if err := tx.Commit(); err != nil {
		return nil, err
	}
	s, err := GetSlime(ctx, userID)
	if err != nil {
		return nil, err
	}
	s.Result = result
	return s, nil
}

func calcStatus(hunger int) string {
	switch {
	case hunger >= 80:
		return "happy"
	case hunger >= 60:
		return "slightly_happy"
	case hunger >= 35:
		return "normal"
	case hunger >= 15:
		return "hungry"
	default:
		return "dying"
	}
}
