package model

import (
	"testing"
	"time"
)

func TestNextStreak(t *testing.T) {
	base := time.Date(2026, 12, 24, 10, 0, 0, 0, time.UTC)
	cases := []struct {
		name      string
		prev      int
		last      time.Time
		startedAt time.Time
		want      int
	}{
		{"初めて", 0, time.Time{}, base, 1},
		{"5分休憩して次", 2, base, base.Add(5 * time.Minute), 3},
		{"ちょうど30分", 2, base, base.Add(30 * time.Minute), 3},
		{"31分空いた", 4, base, base.Add(31 * time.Minute), 1},
		{"翌日", 6, base, base.Add(24 * time.Hour), 1},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			if got := nextStreak(c.prev, c.last, c.startedAt); got != c.want {
				t.Fatalf("nextStreak = %d, want %d", got, c.want)
			}
		})
	}
}
