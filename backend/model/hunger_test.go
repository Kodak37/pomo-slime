package model

import (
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
		s, err := GetSlime(uid)
		if err != nil {
			t.Fatal(err)
		}
		if s.Hunger != c.want {
			t.Errorf("%d から %s 後: hunger = %d, want %d", c.value, c.ago, s.Hunger, c.want)
		}
	}
}

func TestFeedStartsFromDecayedHunger(t *testing.T) {
	setupDB(t)
	uid := newTestUser(t)
	if _, err := db.DB.Exec(`UPDATE slimes SET coins = 100 WHERE user_id = $1`, uid); err != nil {
		t.Fatal(err)
	}
	setHunger(t, uid, 80, "1 day") // 今は30

	s, err := Feed(uid, 15) // おにぎり: +30
	if err != nil {
		t.Fatal(err)
	}
	if s.Hunger != 60 {
		t.Fatalf("hunger = %d, want 60（減った後の30に+30）", s.Hunger)
	}
	if s.Coins != 85 {
		t.Fatalf("coins = %d, want 85", s.Coins)
	}
}

func TestFeedAndBuyReportNotEnoughCoins(t *testing.T) {
	setupDB(t)
	uid := newTestUser(t) // コイン0

	if _, err := Feed(uid, 5); err != ErrNotEnoughCoins {
		t.Fatalf("Feed: err = %v, want ErrNotEnoughCoins", err)
	}
	if _, err := BuyOutfit(uid, 2); err != ErrNotEnoughCoins {
		t.Fatalf("BuyOutfit: err = %v, want ErrNotEnoughCoins", err)
	}
	if _, err := BuyFurniture(uid, 1); err != ErrNotEnoughCoins {
		t.Fatalf("BuyFurniture: err = %v, want ErrNotEnoughCoins", err)
	}
	// 残高不足のときは購入の記録も残らない（ROLLBACK）
	list, _ := GetOutfits(uid)
	for _, o := range list {
		if o.ID == 2 && o.Owned {
			t.Fatal("残高不足なのに着せ替えが所持扱いになった")
		}
	}
}

// 集中を終えると、その場でスライムが元気になる（集中した分だけ。上限100）
func TestCompletingPomodoroFeedsSlime(t *testing.T) {
	setupDB(t)
	uid := newTestUser(t)
	setHunger(t, uid, 80, "1 day") // 今は30
	startedLongAgo(t, uid, 25)

	s, err := AddPomodoroCoins(uid)
	if err != nil {
		t.Fatal(err)
	}
	if s.Hunger != 55 {
		t.Fatalf("hunger = %d, want 55（30に25分ぶん+25）", s.Hunger)
	}

	setHunger(t, uid, 90, "0 seconds")
	startedLongAgo(t, uid, 25)
	if s, err = AddPomodoroCoins(uid); err != nil {
		t.Fatal(err)
	}
	if s.Hunger != 100 {
		t.Fatalf("hunger = %d, want 100（上限）", s.Hunger)
	}
}
