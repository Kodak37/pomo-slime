package model

import (
	"testing"

	"pomodoro-slime/db"
)

func TestValidLayout(t *testing.T) {
	cases := []struct {
		name       string
		x, y, w, h float64
		want       bool
	}{
		{"ふつう", 24, 55, 16, 12, true},
		{"端ちょうど", 0, 0, 100, 100, true},
		{"xがマイナス", -1, 50, 10, 10, false},
		{"yが100超え", 50, 101, 10, 10, false},
		{"幅0", 50, 50, 0, 10, false},
		{"高さが巨大", 50, 50, 10, 1e9, false},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			if got := validLayout(c.x, c.y, c.w, c.h); got != c.want {
				t.Fatalf("validLayout = %v, want %v", got, c.want)
			}
		})
	}
}

func TestEquipNotOwnedOutfitKeepsCurrentOne(t *testing.T) {
	setupDB(t)
	uid := newTestUser(t) // デフォルト衣装(id=1)を装備した状態

	if _, err := EquipOutfit(uid, 7); err != ErrNotOwned {
		t.Fatalf("err = %v, want ErrNotOwned", err)
	}
	list, err := GetOutfits(uid)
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
	t.Cleanup(func() { _, _ = UpdateRoomTheme(uid, "warm") })

	if _, err := UpdateRoomTheme(uid, "<script>"); err != ErrUnknownTheme {
		t.Fatalf("err = %v, want ErrUnknownTheme", err)
	}
	// 海辺は30回で解放。0回では選べない
	if _, err := UpdateRoomTheme(uid, "ocean"); err != ErrLocked {
		t.Fatalf("err = %v, want ErrLocked", err)
	}
	if _, err := db.DB.Exec(`UPDATE slimes SET pomodoro_count = 30 WHERE user_id = $1`, uid); err != nil {
		t.Fatal(err)
	}
	if _, err := UpdateRoomTheme(uid, "ocean"); err != nil {
		t.Fatal(err)
	}
}
