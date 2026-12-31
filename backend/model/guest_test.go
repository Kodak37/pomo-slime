package model

import (
	"context"
	"fmt"
	"slices"
	"testing"
	"time"

	"pomodoro-slime/db"
)

func TestGuestFor(t *testing.T) {
	now := time.Date(2026, 12, 26, 12, 0, 0, 0, jst)
	if g := guestFor("u1", now, GuestMinutes-1); g != "" {
		t.Fatalf("足りない日は来ない: got %q", g)
	}
	g := guestFor("u1", now, GuestMinutes)
	if !slices.Contains(Guests, g) {
		t.Fatalf("知らないおきゃくさん: %q", g)
	}
	// 同じ日なら何度開いても同じ（日本時間の0時〜24時）
	if g2 := guestFor("u1", time.Date(2026, 12, 26, 23, 59, 0, 0, jst), 120); g2 != g {
		t.Fatalf("同じ日で変わった: %q → %q", g, g2)
	}
	// UTCで前の日でも、日本時間で同じ日なら同じ
	if g3 := guestFor("u1", time.Date(2026, 12, 25, 15, 30, 0, 0, time.UTC), GuestMinutes); g3 != g {
		t.Fatalf("日本時間の日付で決めていない: %q → %q", g, g3)
	}
	// 同じ日の中で、時刻をいくつ変えても同じ
	for h := 0; h < 24; h++ {
		if gh := guestFor("u1", time.Date(2026, 12, 26, h, 17, 0, 0, jst), GuestMinutes); gh != g {
			t.Fatalf("%d時に開くと変わった: %q → %q", h, g, gh)
		}
	}
}

// 何人ものユーザーの1年分で、2日続けて同じおきゃくさんが来ない（#335）。
// 以前の形で重なっていた2つ（ずらした先と次の日の元の値が同じ・元の値が3日続けて同じ）も、例外にせずに見る
func TestGuestNeverSameTwoDays(t *testing.T) {
	start := time.Date(2027, 1, 1, 12, 0, 0, 0, jst)
	const users, days = 200, 366
	seen := map[string]bool{}
	shifted, triple := 0, 0
	for u := 0; u < users; u++ {
		uid := fmt.Sprintf("user-%d", u)
		prev := guestFor(uid, start.AddDate(0, 0, -1), GuestMinutes)
		for i := 0; i < days; i++ {
			day := start.AddDate(0, 0, i)
			g := guestFor(uid, day, GuestMinutes)
			seen[g] = true
			if g == prev {
				t.Fatalf("%s の %s が前の日と同じ: %q", uid, day.Format("2006-01-02"), g)
			}
			// きまりどおり: 元の値が前の日に来たおきゃくさんと同じときだけ、次にずらす
			if want := visitAfter(prev, guestOfDay(uid, day)); g != want {
				t.Fatalf("%s の %s: got %q want %q", uid, day.Format("2006-01-02"), g, want)
			}
			b0, b1, b2 := guestOfDay(uid, day.AddDate(0, 0, -2)), guestOfDay(uid, day.AddDate(0, 0, -1)), guestOfDay(uid, day)
			if b1 == b0 && b2 == Guests[(indexOf(b1)+1)%len(Guests)] {
				shifted++
			}
			if b0 == b1 && b1 == b2 {
				triple++
			}
			prev = g
		}
	}
	// 2つの形が実際に試されていること（テストが形を見のがしていない）
	if shifted == 0 || triple == 0 {
		t.Fatalf("重なりやすい形が試されていない: ずらした先と重なる=%d 3日続けて同じ=%d", shifted, triple)
	}
	if len(seen) != len(Guests) {
		t.Fatalf("1年でみんなに会えない: %v", seen)
	}
}

// 以前の重なりの例（#335 の alice）。ずらした次の日に、元の値がずらした先と同じでも重ならない
func TestGuestAfterShift(t *testing.T) {
	// 元の値 snail → snail → bird の並びを、自分で作って確かめる
	if got := visitAfter(visitAfter("snail", "snail"), "bird"); got == "bird" {
		t.Fatalf("ずらして bird が来た次の日に、また bird: %q", got)
	}
}

func TestGuestFromSlime(t *testing.T) {
	setupDB(t)
	uid := newTestUser(t)
	s, err := GetSlime(context.Background(), uid)
	if err != nil {
		t.Fatal(err)
	}
	if s.Guest != "" || len(s.SeenGuests) != 0 {
		t.Fatalf("集中していないのにおきゃくさん: %+v %v", s.Guest, s.SeenGuests)
	}
	addToday := func(n, min int) {
		for i := 0; i < n; i++ {
			if _, err := db.DB.Exec(`INSERT INTO pomodoro_logs (user_id, duration_min, coins_earned, care, completed_at)
				VALUES ($1, $2, 0, 'food', NOW())`, uid, min); err != nil {
				t.Fatal(err)
			}
		}
	}
	// 5分を3回（15分）では来ない（#265。以前は「3回」で来ていた）
	addToday(3, 5)
	if s, err = GetSlime(context.Background(), uid); err != nil {
		t.Fatal(err)
	}
	if s.Guest != "" || s.TodayCount != 3 || s.TodayMin != 15 {
		t.Fatalf("5分×3回ではおきゃくさんは来ないはず: %q 回=%d 分=%d", s.Guest, s.TodayCount, s.TodayMin)
	}
	// 合わせて75分（25分×3回と同じ量）になると来る
	addToday(1, 60)
	if s, err = GetSlime(context.Background(), uid); err != nil {
		t.Fatal(err)
	}
	if s.Guest == "" || !slices.Equal(s.SeenGuests, []string{s.Guest}) {
		t.Fatalf("75分でおきゃくさんが来て、ずかんに残る: %q %v", s.Guest, s.SeenGuests)
	}
	// もう一度開いても二重に残らない
	if s, err = GetSlime(context.Background(), uid); err != nil {
		t.Fatal(err)
	}
	if len(s.SeenGuests) != 1 {
		t.Fatalf("二重に残った: %v", s.SeenGuests)
	}
}

func TestGuestNeeds25x3(t *testing.T) {
	setupDB(t)
	uid := newTestUser(t)
	for i := 0; i < 3; i++ {
		if _, err := db.DB.Exec(`INSERT INTO pomodoro_logs (user_id, duration_min, coins_earned, care, completed_at)
			VALUES ($1, 25, 0, 'play', NOW())`, uid); err != nil {
			t.Fatal(err)
		}
	}
	s, err := GetSlime(context.Background(), uid)
	if err != nil {
		t.Fatal(err)
	}
	if s.Guest == "" {
		t.Fatalf("25分×3回ではおきゃくさんが来るはず: 分=%d", s.TodayMin)
	}
}
