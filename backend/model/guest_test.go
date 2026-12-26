package model

import (
	"slices"
	"testing"
	"time"

	"pomodoro-slime/db"
)

func TestGuestFor(t *testing.T) {
	now := time.Date(2026, 12, 26, 12, 0, 0, 0, jst)
	if g := guestFor("u1", now, GuestThreshold-1); g != "" {
		t.Fatalf("足りない日は来ない: got %q", g)
	}
	g := guestFor("u1", now, GuestThreshold)
	if !slices.Contains(Guests, g) {
		t.Fatalf("知らないおきゃくさん: %q", g)
	}
	// 同じ日なら何度開いても同じ（日本時間の0時〜24時）
	if g2 := guestFor("u1", time.Date(2026, 12, 26, 23, 59, 0, 0, jst), 9); g2 != g {
		t.Fatalf("同じ日で変わった: %q → %q", g, g2)
	}
	// UTCで前の日でも、日本時間で同じ日なら同じ
	if g3 := guestFor("u1", time.Date(2026, 12, 25, 15, 30, 0, 0, time.UTC), 3); g3 != g {
		t.Fatalf("日本時間の日付で決めていない: %q → %q", g, g3)
	}
	// 続く日に同じおきゃくさんが来ない
	start := time.Date(2026, 1, 1, 12, 0, 0, 0, jst)
	seen := map[string]bool{}
	for i := 0; i < 60; i++ {
		a := guestFor("u2", start.AddDate(0, 0, i), 3)
		b := guestFor("u2", start.AddDate(0, 0, i+1), 3)
		seen[a] = true
		if a == b {
			// 前の日を避けたあとで、さらにその前の日と重なることはある（2日続けてだけ避ける）
			if guestOfDay("u2", start.AddDate(0, 0, i+1)) != guestOfDay("u2", start.AddDate(0, 0, i)) {
				t.Fatalf("%d日目と次の日が同じ: %q", i, a)
			}
		}
	}
	if len(seen) < len(Guests)-1 {
		t.Fatalf("60日で会えるおきゃくさんが少なすぎる: %v", seen)
	}
}

func TestGuestFromSlime(t *testing.T) {
	setupDB(t)
	uid := newTestUser(t)
	s, err := GetSlime(uid)
	if err != nil {
		t.Fatal(err)
	}
	if s.Guest != "" || len(s.SeenGuests) != 0 {
		t.Fatalf("集中していないのにおきゃくさん: %+v %v", s.Guest, s.SeenGuests)
	}
	for i := 0; i < GuestThreshold; i++ {
		if _, err := db.DB.Exec(`INSERT INTO pomodoro_logs (user_id, duration_min, coins_earned, care, completed_at)
			VALUES ($1, 25, 0, 'food', NOW())`, uid); err != nil {
			t.Fatal(err)
		}
	}
	if s, err = GetSlime(uid); err != nil {
		t.Fatal(err)
	}
	if s.Guest == "" || !slices.Equal(s.SeenGuests, []string{s.Guest}) {
		t.Fatalf("3回でおきゃくさんが来て、ずかんに残る: %q %v", s.Guest, s.SeenGuests)
	}
	// もう一度開いても二重に残らない
	if s, err = GetSlime(uid); err != nil {
		t.Fatal(err)
	}
	if len(s.SeenGuests) != 1 {
		t.Fatalf("二重に残った: %v", s.SeenGuests)
	}
}
