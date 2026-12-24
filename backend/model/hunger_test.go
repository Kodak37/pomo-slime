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
		{80, "5 minutes", 78},   // 5分で2減る
		{80, "1 hour", 56},      // 60分で24減る
		{80, "1 day", 0},        // 0より下にはならない
		{80, "149 seconds", 80}, // 150秒たつまでは減らない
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
	setHunger(t, uid, 80, "1 hour") // 今は56

	s, err := Feed(uid, 15) // おにぎり: +30
	if err != nil {
		t.Fatal(err)
	}
	if s.Hunger != 86 {
		t.Fatalf("hunger = %d, want 86（減った後の56に+30）", s.Hunger)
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
