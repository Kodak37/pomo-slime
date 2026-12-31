package model

import (
	"context"
	"testing"

	"pomodoro-slime/db"
)

// setHunger は「ago 前に空腹度が value だった」状態を作る
func setHunger(t *testing.T, uid string, value int, ago string) {
	t.Helper()
	if _, err := db.DB.Exec(`UPDATE slimes SET hunger = $1, hunger_updated_at = NOW() - $2::interval WHERE user_id = $3`, value, ago, uid); err != nil {
		t.Fatal(err)
	}
}

func TestHungerDecaysWhileServerIsAsleep(t *testing.T) {
	setupDB(t)
	uid := newTestUser(t)

	cases := []struct {
		value int
		ago   string
		want  int
	}{
		{80, "0 seconds", 80},
		{80, "28 minutes", 80}, // 28.8分たつまでは減らない
		{80, "29 minutes", 79}, // 28.8分で1減る
		{80, "1 day", 30},      // 1日で50減る
		{80, "3 days", 0},      // 0より下にはならない
	}
	for _, c := range cases {
		setHunger(t, uid, c.value, c.ago)
		s, err := GetSlime(context.Background(), uid)
		if err != nil {
			t.Fatal(err)
		}
		if s.Hunger != c.want {
			t.Errorf("%d から %s 後: hunger = %d, want %d", c.value, c.ago, s.Hunger, c.want)
		}
	}
}

// 集中を終えると、その場でスライムが元気になる（集中した分だけ。上限100）
func TestCompletingPomodoroFeedsSlime(t *testing.T) {
	setupDB(t)
	uid := newTestUser(t)
	setHunger(t, uid, 80, "1 day") // 今は30
	startedLongAgo(t, uid, 25)

	s, err := CompletePomodoro(context.Background(), uid)
	if err != nil {
		t.Fatal(err)
	}
	if s.Hunger != 55 {
		t.Fatalf("hunger = %d, want 55（30に25分ぶん+25）", s.Hunger)
	}

	setHunger(t, uid, 90, "0 seconds")
	startedLongAgo(t, uid, 25)
	if s, err = CompletePomodoro(context.Background(), uid); err != nil {
		t.Fatal(err)
	}
	if s.Hunger != 100 {
		t.Fatalf("hunger = %d, want 100（上限）", s.Hunger)
	}
}
