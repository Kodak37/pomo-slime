package model

import (
	"context"
	"testing"

	"pomodoro-slime/db"
)

func TestEquipNotOwnedOutfitKeepsCurrentOne(t *testing.T) {
	setupDB(t)
	uid := newTestUser(t) // デフォルト衣装(id=1)を装備した状態

	if _, err := EquipOutfit(context.Background(), uid, 7); err != ErrNotOwned {
		t.Fatalf("err = %v, want ErrNotOwned", err)
	}
	list, err := GetOutfits(context.Background(), uid)
	if err != nil {
		t.Fatal(err)
	}
	for _, o := range list {
		if o.ID == 1 && !o.Equipped {
			t.Fatal("未所持の装備を試したら、元の装備が外れた")
		}
	}
}

func TestUnknownThemeIsRejected(t *testing.T) {
	setupDB(t)
	uid := newTestUser(t)
	t.Cleanup(func() { _, _ = UpdateRoomTheme(context.Background(), uid, "warm") })

	if _, err := UpdateRoomTheme(context.Background(), uid, "<script>"); err != ErrUnknownTheme {
		t.Fatalf("err = %v, want ErrUnknownTheme", err)
	}
	// 海辺は30回で解放。0回では選べない
	if _, err := UpdateRoomTheme(context.Background(), uid, "ocean"); err != ErrLocked {
		t.Fatalf("err = %v, want ErrLocked", err)
	}
	if _, err := db.DB.Exec(`UPDATE slimes SET pomodoro_count = 30 WHERE user_id = $1`, uid); err != nil {
		t.Fatal(err)
	}
	if _, err := UpdateRoomTheme(context.Background(), uid, "ocean"); err != nil {
		t.Fatal(err)
	}
}

// 見た目（#121）: 部位ごとに選べて、選べないものは何も変えずに断る
func TestLook(t *testing.T) {
	setupDB(t)
	uid := newTestUser(t)
	l, err := GetLook(context.Background(), uid)
	if err != nil {
		t.Fatal(err)
	}
	if l.Body != 1 || l.Star != 0 || l.Hat != 0 || l.HatType != "none" || l.StarColor != "" {
		t.Fatalf("はじめはデフォルトの色・星はもとのまま・帽子なしのはず: %+v", l)
	}
	// まだ解放されていない帽子は選べない
	if _, err := SetLook(context.Background(), uid, 1, 0, 7); err != ErrNotOwned {
		t.Fatalf("err = %v, want ErrNotOwned", err)
	}
	// 帽子のない着せ替えは「あたま」に選べない
	if _, err := SetLook(context.Background(), uid, 1, 0, 1); err != ErrUnknownLook {
		t.Fatalf("err = %v, want ErrUnknownLook", err)
	}
	// 集中した回数で解放されれば、色と帽子を別々に選べる（青いからだに、おうかん、星は赤）
	if _, err := db.DB.Exec(`UPDATE slimes SET pomodoro_count = 40 WHERE user_id = $1`, uid); err != nil {
		t.Fatal(err)
	}
	if l, err = SetLook(context.Background(), uid, 2, 6, 5); err != nil {
		t.Fatal(err)
	}
	if l.BodyColor != "#60a5fa" || l.StarColor != "#ef4444" || l.HatType != "crown" {
		t.Fatalf("選んだとおりのはず: %+v", l)
	}
}

// まだ部位ごとに選んでいなければ、これまで着ていた着せ替えから決まる（#121）
func TestLookFromEquipped(t *testing.T) {
	setupDB(t)
	uid := newTestUser(t)
	if _, err := db.DB.Exec(`UPDATE user_outfits SET equipped = FALSE WHERE user_id = $1`, uid); err != nil {
		t.Fatal(err)
	}
	if _, err := db.DB.Exec(`INSERT INTO user_outfits (user_id, outfit_id, equipped) VALUES ($1, 6, TRUE)`, uid); err != nil {
		t.Fatal(err)
	}
	l, err := GetLook(context.Background(), uid)
	if err != nil {
		t.Fatal(err)
	}
	if l.Body != 6 || l.Hat != 6 || l.HatType != "santa" || l.Star != 0 {
		t.Fatalf("サンタを着ていたら、赤いからだにサンタのぼうしのはず: %+v", l)
	}
}

// INTEGER に入らない id（#326）: DB に聞く前に ErrUnknownLook（400 invalid_input）で断る。前は DB に断られて 500 だった
func TestLookIDTooBig(t *testing.T) {
	setupDB(t)
	uid := newTestUser(t)
	const big = 3000000000
	for _, c := range [][3]int{{big, 0, 0}, {1, big, 0}, {1, 0, big}} {
		if _, err := SetLook(context.Background(), uid, c[0], c[1], c[2]); err != ErrUnknownLook {
			t.Errorf("SetLook(%v) err = %v, want ErrUnknownLook", c, err)
		}
	}
}
