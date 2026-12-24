package model

import (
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
		hunger, mood, weight int
		want                 string
	}{
		{10, 90, 50, "melted"},
		{30, 90, 50, "hungry"},
		{80, 20, 50, "sulky"},
		{80, 80, 80, "chubby"},
		{80, 80, 20, "fit"},
		{80, 80, 50, "happy"},
		{50, 50, 50, "normal"},
	}
	for _, c := range cases {
		if got := calcForm(c.hunger, c.mood, c.weight); got != c.want {
			t.Errorf("calcForm(%d,%d,%d) = %s, want %s", c.hunger, c.mood, c.weight, got, c.want)
		}
	}
}

// 選んだ世話が、最後まで集中したときに実行される
func TestCompletingPomodoroDoesChosenCare(t *testing.T) {
	setupDB(t)
	uid := newTestUser(t)
	if _, _, err := StartPomodoro(uid, 25, CarePlay); err != nil {
		t.Fatal(err)
	}
	if _, err := db.DB.Exec(`UPDATE slimes SET pomodoro_started_at = NOW() - INTERVAL '26 minutes', mood = 40, mood_updated_at = NOW() WHERE user_id = $1`, uid); err != nil {
		t.Fatal(err)
	}
	s, err := AddPomodoroCoins(uid)
	if err != nil {
		t.Fatal(err)
	}
	if s.Result == nil || s.Result.Care != CarePlay || s.Result.Mood != 25 {
		t.Fatalf("あそぶでごきげん+25のはず: %+v", s.Result)
	}
	if s.Mood != 65 || s.Care.Play != 1 || s.LastCare != CarePlay {
		t.Fatalf("mood=%d play=%d last=%s", s.Mood, s.Care.Play, s.LastCare)
	}
	if _, _, err := StartPomodoro(uid, 25, "sleep"); err != ErrUnknownCare {
		t.Fatalf("知らない世話は断る: %v", err)
	}
	// きろくにも、その回の世話が残る（#100）
	logs, err := GetLogs(uid, 10)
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
	if _, err := Pet(uid); err != ErrPetNotNow {
		t.Fatalf("集中していないのに触れ合えた: %v", err)
	}
	startedLongAgo(t, uid, 25)
	s, err := AddPomodoroCoins(uid)
	if err != nil {
		t.Fatal(err)
	}
	if s.PetsLeft != petLimit {
		t.Fatalf("petsLeft = %d", s.PetsLeft)
	}
	for i := 0; i < petLimit; i++ {
		if _, err := Pet(uid); err != nil {
			t.Fatalf("%d回目: %v", i+1, err)
		}
	}
	if _, err := Pet(uid); err != ErrPetNotNow {
		t.Fatalf("4回目は断るはず: %v", err)
	}
}

// 最後に集中を終えた時刻（久しぶりに開いたときの「おかえり」用、#106）
func TestLastDoneAt(t *testing.T) {
	setupDB(t)
	uid := newTestUser(t)
	s, err := GetSlime(uid)
	if err != nil {
		t.Fatal(err)
	}
	if s.LastDoneAt != nil {
		t.Fatalf("まだ一度も終えていなければ空のはず: %v", s.LastDoneAt)
	}
	startedLongAgo(t, uid, 25)
	if _, err := AddPomodoroCoins(uid); err != nil {
		t.Fatal(err)
	}
	if s, err = GetSlime(uid); err != nil {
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
	s, err := GetSlime(uid)
	if err != nil {
		t.Fatal(err)
	}
	if len(s.SeenForms) != 1 || s.SeenForms[0] != s.Form {
		t.Fatalf("今の姿だけが入るはず: %v (form=%s)", s.SeenForms, s.Form)
	}
	if s, err = GetSlime(uid); err != nil {
		t.Fatal(err)
	}
	if len(s.SeenForms) != 1 {
		t.Fatalf("同じ姿は二重に入らないはず: %v", s.SeenForms)
	}
	if _, err := db.DB.Exec(`UPDATE slimes SET hunger = 5, hunger_updated_at = NOW() WHERE user_id = $1`, uid); err != nil {
		t.Fatal(err)
	}
	if s, err = GetSlime(uid); err != nil {
		t.Fatal(err)
	}
	if s.Form != "melted" || len(s.SeenForms) != 2 || s.SeenForms[1] != "melted" {
		t.Fatalf("とけた姿が足されるはず: form=%s seen=%v", s.Form, s.SeenForms)
	}
}
