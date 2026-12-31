package model

import (
	"context"
	"encoding/json"
	"slices"
	"testing"
	"time"

	"pomodoro-slime/db"
)

func TestApplyCare(t *testing.T) {
	cases := []struct {
		name                 string
		care                 string
		hunger, mood, weight int
		wantH, wantM, wantW  int
	}{
		{"ごはんでおなかが増える", CareFood, 40, 50, 50, 65, 50, 50},
		{"いっぱいなのに食べると太る", CareFood, 95, 50, 50, 100, 50, 60},
		{"あそぶとごきげんが増え、少しおなかが減る", CarePlay, 50, 40, 50, 45, 65, 50},
		{"トレーニングでひきしまり、おなかが減る", CareTrain, 50, 50, 50, 42, 55, 38},
		{"0〜100に収まる", CareTrain, 3, 98, 5, 0, 100, 0},
	}
	for _, c := range cases {
		h, m, w := applyCare(c.care, c.hunger, c.mood, c.weight, 25)
		if h != c.wantH || m != c.wantM || w != c.wantW {
			t.Errorf("%s: got (%d,%d,%d), want (%d,%d,%d)", c.name, h, m, w, c.wantH, c.wantM, c.wantW)
		}
	}
}

func TestCalcForm(t *testing.T) {
	cases := []struct {
		hunger, mood int
		want         string
	}{
		{10, 90, "melted"},
		{30, 90, "hungry"},
		{80, 20, "sulky"},
		{80, 80, GrowthMuscle},
	}
	for _, c := range cases {
		if got := calcForm(c.hunger, c.mood, GrowthMuscle); got != c.want {
			t.Errorf("calcForm(%d,%d) = %s, want %s", c.hunger, c.mood, got, c.want)
		}
	}
}

// 育ち（#139）: 重みつきの点数の量で段階、内訳で枝分かれ
func TestCalcGrowth(t *testing.T) {
	// 点数は「分×日の重み」（#265）。今日の25分は 25×7=175点
	const u = focusUnitMin
	cases := []struct {
		name              string
		food, play, train int
		want              string
	}{
		{"何もしていない", 0, 0, 0, GrowthNonbiri},
		{"少しだけ（今日25分を2回）", 7 * u, 7 * u, 0, GrowthNonbiri},
		{"今日25分を3回トレーニング", 0, 0, 21 * u, GrowthMuscle},
		{"今日5分を3回トレーニング", 0, 0, 7 * 15, GrowthNonbiri},
		{"ごはんが半分", 14 * u, 7 * u, 7 * u, GrowthChubby},
		{"あそぶが多い", 7 * u, 21 * u, 0, GrowthBouncy},
		{"ばらばら", 10 * u, 10 * u, 10 * u, GrowthRound},
		{"ごはんとトレーニングが同点", 14 * u, 0, 14 * u, GrowthRound},
		{"たくさんトレーニング", 10 * u, 10 * u, 60 * u, GrowthGorigori},
		{"たくさんごはん", 50 * u, 10 * u, 10 * u, GrowthDossiri},
		{"たくさんあそぶ", 10 * u, 50 * u, 10 * u, GrowthKirakira},
		{"たくさん、ばらばら", 25 * u, 25 * u, 25 * u, GrowthKing},
	}
	for _, c := range cases {
		if got := calcGrowth(c.food, c.play, c.train); got != c.want {
			t.Errorf("%s: calcGrowth(%d,%d,%d) = %s, want %s", c.name, c.food, c.play, c.train, got, c.want)
		}
	}
}

// 育ち（#139）: 記録から直近7日を、古い日ほど軽く数える。7日前の記録は数えない。
// 1回の重さは集中した分に比例する（#265）。5分を何回くり返しても、同じ分だけ集中しないと育たない
func TestGrowthFromLogs(t *testing.T) {
	setupDB(t)
	uid := newTestUser(t)
	add := func(daysAgo int, care string, n, min int) {
		for i := 0; i < n; i++ {
			if _, err := db.DB.Exec(`INSERT INTO pomodoro_logs (user_id, duration_min, coins_earned, care, completed_at)
				VALUES ($1, $4, 0, $2, (date_trunc('day', NOW() AT TIME ZONE 'Asia/Tokyo') + INTERVAL '12 hours'
					- make_interval(days => $3)) AT TIME ZONE 'Asia/Tokyo')`, uid, care, daysAgo, min); err != nil {
				t.Fatal(err)
			}
		}
	}
	add(0, CareTrain, 1, 25) // 25×7=175点
	add(1, CareTrain, 1, 50) // 50×6=300点
	add(6, CareFood, 1, 25)  // 25×1=25点
	add(7, CareFood, 5, 25)  // 数えない
	s, err := GetSlime(context.Background(), uid)
	if err != nil {
		t.Fatal(err)
	}
	if s.Week != (CareCount{Food: 25, Play: 0, Train: 475}) {
		t.Fatalf("重みつきの点数がちがう: %+v", s.Week)
	}
	if s.WeekMin != (CareCount{Food: 25, Play: 0, Train: 75}) {
		t.Fatalf("分がちがう: %+v", s.WeekMin)
	}
	if s.Growth != GrowthNonbiri {
		t.Fatalf("525点未満はのんびりのはず: %s", s.Growth)
	}
	// 今日5分を4回（20分×7=140点。合わせて615点で1段目）。
	// 以前の数え方なら4回で、25分を4回したのと同じだけ数えられ、短く刻むほど得をしていた
	add(0, CareTrain, 4, 5)
	if s, err = GetSlime(context.Background(), uid); err != nil {
		t.Fatal(err)
	}
	if s.Week.Train != 475+4*5*7 {
		t.Fatalf("5分の回は5分ぶんだけ数えるはず: %+v", s.Week)
	}
	if s.Growth != GrowthMuscle {
		t.Fatalf("トレーニングが多いのでムキムキのはず: %s (%+v)", s.Growth, s.Week)
	}
}

// 解放（#265）: 25分で1回分。#265 より前からの人（focus_min が NULL）は、それまでの回数×25分から始めるので、
// 数え方を変えても、以前の数え方で解放されていたものは消えない
func TestFocusMinForUnlocks(t *testing.T) {
	setupDB(t)
	uid := newTestUser(t)
	if _, err := db.DB.Exec(`UPDATE slimes SET pomodoro_count = 6, focus_min = NULL WHERE user_id = $1`, uid); err != nil {
		t.Fatal(err)
	}
	s, err := GetSlime(context.Background(), uid)
	if err != nil {
		t.Fatal(err)
	}
	if s.FocusMin != 150 || !slices.Contains(s.Unlocks.Furniture, 1) {
		t.Fatalf("以前の6回は150分として数え、6回目の家具（木の机）は残るはず: %d %v", s.FocusMin, s.Unlocks.Furniture)
	}
	// 5分を1回やると、155分になる（回数は7回）
	if _, err := db.DB.Exec(`UPDATE slimes SET pomodoro_started_at = NOW() - INTERVAL '6 minutes', pomodoro_planned_min = 5, pomodoro_care = 'food'
		WHERE user_id = $1`, uid); err != nil {
		t.Fatal(err)
	}
	if s, err = AddPomodoroCoins(context.Background(), uid); err != nil {
		t.Fatal(err)
	}
	if s.FocusMin != 155 || s.PomodoroCount != 7 {
		t.Fatalf("5分の回は5分だけ足すはず: %d分 %d回", s.FocusMin, s.PomodoroCount)
	}
	if s.Unlocks.Next == nil || s.Unlocks.Next.At != 8 {
		t.Fatalf("155分＝6回分なので、次は8回分のサンゴのはず: %+v", s.Unlocks.Next)
	}
}

func TestCompletingPomodoroDoesChosenCare(t *testing.T) {
	setupDB(t)
	uid := newTestUser(t)
	if _, _, err := StartPomodoro(context.Background(), uid, 25, CarePlay); err != nil {
		t.Fatal(err)
	}
	if _, err := db.DB.Exec(`UPDATE slimes SET pomodoro_started_at = NOW() - INTERVAL '26 minutes', mood = 40, mood_updated_at = NOW() WHERE user_id = $1`, uid); err != nil {
		t.Fatal(err)
	}
	s, err := AddPomodoroCoins(context.Background(), uid)
	if err != nil {
		t.Fatal(err)
	}
	if s.Result == nil || s.Result.Care != CarePlay || s.Result.Mood != 25 {
		t.Fatalf("あそぶでごきげん+25のはず: %+v", s.Result)
	}
	if s.Mood != 65 || s.Care.Play != 1 || s.LastCare != CarePlay {
		t.Fatalf("mood=%d play=%d last=%s", s.Mood, s.Care.Play, s.LastCare)
	}
	if _, _, err := StartPomodoro(context.Background(), uid, 25, "sleep"); err != ErrUnknownCare {
		t.Fatalf("知らない世話は断る: %v", err)
	}
	// きろくにも、その回の世話が残る（#100）
	logs, err := GetLogs(context.Background(), uid, 10)
	if err != nil {
		t.Fatal(err)
	}
	if len(logs) != 1 || logs[0].Care != CarePlay {
		t.Fatalf("きろくの世話はあそぶのはず: %+v", logs)
	}
}

// 触れ合いは、集中を終えた後の休憩中に3回まで
func TestPetOnlyDuringBreak(t *testing.T) {
	setupDB(t)
	uid := newTestUser(t)
	if _, err := Pet(context.Background(), uid); err != ErrPetNotNow {
		t.Fatalf("集中していないのに触れ合えた: %v", err)
	}
	startedLongAgo(t, uid, 25)
	s, err := AddPomodoroCoins(context.Background(), uid)
	if err != nil {
		t.Fatal(err)
	}
	if s.PetsLeft != petLimit {
		t.Fatalf("petsLeft = %d", s.PetsLeft)
	}
	for i := 0; i < petLimit; i++ {
		if _, err := Pet(context.Background(), uid); err != nil {
			t.Fatalf("%d回目: %v", i+1, err)
		}
	}
	if _, err := Pet(context.Background(), uid); err != ErrPetNotNow {
		t.Fatalf("4回目は断るはず: %v", err)
	}
}

// 次の集中を始めたあとは、休憩の10分の間でも触れ合えない（集中中はタイマーだけ、#328）。
// 画面のボタンは消えるが、別の端末で集中しているときはサーバーが断る
func TestPetNotAfterNextStart(t *testing.T) {
	setupDB(t)
	ctx := context.Background()
	uid := newTestUser(t)
	startedLongAgo(t, uid, 25)
	if _, err := AddPomodoroCoins(ctx, uid); err != nil {
		t.Fatal(err)
	}
	if _, _, err := StartPomodoro(ctx, uid, 25, CareFood); err != nil {
		t.Fatal(err)
	}
	s, err := GetSlime(ctx, uid)
	if err != nil {
		t.Fatal(err)
	}
	if s.PetsLeft != 0 {
		t.Fatalf("集中中なのに petsLeft = %d（0 のはず）", s.PetsLeft)
	}
	if _, err := Pet(ctx, uid); err != ErrPetNotNow {
		t.Fatalf("集中中なのに触れ合えた: %v", err)
	}
	var pets int
	if err := db.DB.QueryRow(`SELECT pets_since_done FROM slimes WHERE user_id = $1`, uid).Scan(&pets); err != nil || pets != 0 {
		t.Fatalf("断ったのに回数が減った: pets_since_done = %d, %v", pets, err)
	}
}

// 始めてすぐやめたら、休憩の10分のうちはまた触れ合える（#328）。
// 開始時刻は、画面が受け取った JSON の文字列のまま送り返して消せる
func TestPetAfterCancel(t *testing.T) {
	setupDB(t)
	ctx := context.Background()
	uid := newTestUser(t)
	startedLongAgo(t, uid, 25)
	if _, err := AddPomodoroCoins(ctx, uid); err != nil {
		t.Fatal(err)
	}
	startedAt, _, err := StartPomodoro(ctx, uid, 25, CareFood)
	if err != nil {
		t.Fatal(err)
	}
	// 画面には JSON で届き、その文字列がそのまま送り返される（handler.PomodoroCancel は RFC3339Nano で読む）
	b, err := json.Marshal(startedAt)
	if err != nil {
		t.Fatal(err)
	}
	var sent string
	if err := json.Unmarshal(b, &sent); err != nil {
		t.Fatal(err)
	}
	back, err := time.Parse(time.RFC3339Nano, sent)
	if err != nil {
		t.Fatal(err)
	}

	// ちがう回の開始時刻（ほかの端末で始めなおす前の古い画面）では消さない
	s, err := CancelPomodoro(ctx, uid, back.Add(-time.Second))
	if err != nil {
		t.Fatal(err)
	}
	if s.PomodoroStartedAt == nil || s.PetsLeft != 0 {
		t.Fatalf("ちがう回の時刻で消えた: startedAt=%v petsLeft=%d", s.PomodoroStartedAt, s.PetsLeft)
	}

	s, err = CancelPomodoro(ctx, uid, back)
	if err != nil {
		t.Fatal(err)
	}
	if s.PomodoroStartedAt != nil {
		t.Fatalf("やめたのに開始が残っている: %v", s.PomodoroStartedAt)
	}
	if s.PetsLeft != petLimit {
		t.Fatalf("やめたあと petsLeft = %d（%d のはず）", s.PetsLeft, petLimit)
	}
	if _, err := Pet(ctx, uid); err != nil {
		t.Fatalf("やめたあとは触れ合えるはず: %v", err)
	}
	// やめた回は数えない
	if _, err := AddPomodoroCoins(ctx, uid); err != ErrNotStarted {
		t.Fatalf("やめた回が数えられた: %v", err)
	}
}

// 最後に集中を終えた時刻（久しぶりに開いたときの「おかえり」用、#106）
func TestLastDoneAt(t *testing.T) {
	setupDB(t)
	uid := newTestUser(t)
	s, err := GetSlime(context.Background(), uid)
	if err != nil {
		t.Fatal(err)
	}
	if s.LastDoneAt != nil {
		t.Fatalf("まだ一度も終えていなければ空のはず: %v", s.LastDoneAt)
	}
	startedLongAgo(t, uid, 25)
	if _, err := AddPomodoroCoins(context.Background(), uid); err != nil {
		t.Fatal(err)
	}
	if s, err = GetSlime(context.Background(), uid); err != nil {
		t.Fatal(err)
	}
	if s.LastDoneAt == nil || time.Since(*s.LastDoneAt) > time.Minute {
		t.Fatalf("今終えた時刻が入るはず: %v", s.LastDoneAt)
	}
}

// ずかん（#118）: 見た姿がアカウントに残り、同じ姿は二重に入らない
func TestSeenForms(t *testing.T) {
	setupDB(t)
	uid := newTestUser(t)
	s, err := GetSlime(context.Background(), uid)
	if err != nil {
		t.Fatal(err)
	}
	if len(s.SeenForms) != 1 || s.SeenForms[0] != s.Form {
		t.Fatalf("今の姿だけが入るはず: %v (form=%s)", s.SeenForms, s.Form)
	}
	if s, err = GetSlime(context.Background(), uid); err != nil {
		t.Fatal(err)
	}
	if len(s.SeenForms) != 1 {
		t.Fatalf("同じ姿は二重に入らないはず: %v", s.SeenForms)
	}
	if _, err := db.DB.Exec(`UPDATE slimes SET hunger = 5, hunger_updated_at = NOW() WHERE user_id = $1`, uid); err != nil {
		t.Fatal(err)
	}
	if s, err = GetSlime(context.Background(), uid); err != nil {
		t.Fatal(err)
	}
	if s.Form != "melted" || len(s.SeenForms) != 2 || s.SeenForms[1] != "melted" {
		t.Fatalf("とけた姿が足されるはず: form=%s seen=%v", s.Form, s.SeenForms)
	}
}
