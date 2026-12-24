package model

import (
	"testing"
	"time"
)

func TestPomodoroReward(t *testing.T) {
	cases := []struct {
		name           string
		streak         int
		durationMin    int
		happinessBonus int
		want           int
	}{
		// 25分ちょうど・連続1回目・ボーナスなし: base=10
		{"baseline", 1, 25, 0, 10},
		// 連続3回目: base = 10 + (3-1)*2 = 14
		{"streak", 3, 25, 0, 14},
		// 連続ボーナスは+10で頭打ち: 10回目でも base=20
		{"streak capped", 10, 25, 0, 20},
		// セッション長のズレでペナルティ: deviation=10 -> penalty40% -> 10*0.6=6
		{"duration penalty", 1, 35, 0, 6},
		// ペナルティ上限80%: deviation=25 -> 100% -> 80%上限 -> 10*0.2=2
		{"penalty capped", 1, 50, 0, 2},
		// 家具ボーナス: base10 + 10*20/20 = 20
		{"happiness bonus", 1, 25, 20, 20},
		// 極端なズレでもペナルティは80%止まり: base10 -> 10*0.2=2（1未満にはならない）
		{"penalty stays capped", 1, 120, 0, 2},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			got := pomodoroReward(c.streak, c.durationMin, c.happinessBonus)
			if got != c.want {
				t.Errorf("pomodoroReward(%d,%d,%d) = %d, want %d",
					c.streak, c.durationMin, c.happinessBonus, got, c.want)
			}
		})
	}
}

func TestMinigameReward(t *testing.T) {
	cases := []struct {
		game   string
		score  int
		want   int
		wantOK bool
	}{
		{"merge", 5, 5, true},      // 5 * 1
		{"merge", 1000, 100, true}, // 上限100でクランプ
		{"catch", 5, 0, false},     // 作り直す前のゲームはもう受け付けない
		{"merge", 80, 80, true},    // 80 * 1
		{"dodge", 10, 0, false},    // 同上
		{"merge", -5, 0, true},     // 負スコアは0
		{"unknown", 100, 0, false}, // 未知ゲームは付与しない
	}
	for _, c := range cases {
		got, ok := minigameReward(c.game, c.score)
		if got != c.want || ok != c.wantOK {
			t.Errorf("minigameReward(%q,%d) = (%d,%v), want (%d,%v)",
				c.game, c.score, got, ok, c.want, c.wantOK)
		}
	}
}

func TestFeedFood(t *testing.T) {
	cases := []struct {
		reqCost  int
		wantCost int
		wantGain int
	}{
		{5, 5, 10},
		{15, 15, 30},
		{30, 30, 60},
		// ホワイトリスト外（負値・任意値）は最安の餌にフォールバック
		{-1000000, 5, 10},
		{9999, 5, 10},
		{0, 5, 10},
	}
	for _, c := range cases {
		cost, gain := feedFood(c.reqCost)
		if cost != c.wantCost || gain != c.wantGain {
			t.Errorf("feedFood(%d) = (%d,%d), want (%d,%d)",
				c.reqCost, cost, gain, c.wantCost, c.wantGain)
		}
	}
}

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
