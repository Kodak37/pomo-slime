package model

import (
	"errors"
	"strconv"

	"pomodoro-slime/db"
)

// 世話（docs/VISION.md、2026-12-24 23時の見直し「タイマー1回＝世話1回」）。
// 始める前に世話を選び、最後まで集中するとその世話が実行される。効き目は集中した時間に比例する（25分で1回分）。

// ErrUnknownCare は知らない世話の種類が指定されたことを表す。
var ErrUnknownCare = errors.New("unknown care")

// ErrPetNotNow は休憩中でない・触れ合いの回数を使い切ったときに触れ合おうとしたことを表す。
var ErrPetNotNow = errors.New("pet not now")

const (
	CareFood  = "food"  // ごはん: おなかが増える。いっぱいなのに食べると太る
	CarePlay  = "play"  // あそぶ: ごきげんが増える。少しおなかが減る
	CareTrain = "train" // トレーニング: 体がひきしまる。おなかが減る
)

func validCare(c string) bool { return c == CareFood || c == CarePlay || c == CareTrain }

// moodSQL はごきげんの「今の値」。おなかと同じく 1728秒（28.8分）で1減る（1日で50）
const moodSQL = `GREATEST(0, mood - FLOOR(EXTRACT(EPOCH FROM NOW() - mood_updated_at) / 1728)::int)`

// petWindowMin は、集中を終えてから触れ合える時間（休憩の5分＋少し）。petLimit はその間に触れ合える回数
const (
	petWindowMin = 10
	petLimit     = 3
	petMood      = 3
)

// CareResult は世話の前後の変化。終わった瞬間の反応を画面で出すために返す
type CareResult struct {
	Care   string `json:"care"`
	Hunger int    `json:"hunger"` // 増えた量（減ったときは負）
	Mood   int    `json:"mood"`
	Weight int    `json:"weight"`
}

func clamp100(v int) int {
	if v < 0 {
		return 0
	}
	if v > 100 {
		return 100
	}
	return v
}

// applyCare は今の状態に世話をした後の状態を返す純粋関数。
// amount は効き目の大きさ（集中した分。25分なら25）
func applyCare(care string, hunger, mood, weight, amount int) (int, int, int) {
	switch care {
	case CareFood:
		next := hunger + amount
		// おなかに入りきらなかった分の半分だけ太る（食べすぎ）
		if next > 100 {
			weight += (next - 100) / 2
		}
		hunger = next
	case CarePlay:
		mood += amount
		hunger -= amount / 5
	case CareTrain:
		weight -= amount / 2
		hunger -= amount / 3
		mood += amount / 5
	}
	return clamp100(hunger), clamp100(mood), clamp100(weight)
}

// calcForm は今の姿。状態ごとの絵（#87）を選ぶもとになる。優先度の高いものから決める
//   - melted: おなかがほぼ空（溶けてぺたんとなる。いなくなりはしない）
//   - hungry: おなかが空いている
//   - sulky: ごきげんが悪い
//   - chubby / fit: 体つき
//   - happy: おなかもごきげんも十分
//   - normal
func calcForm(hunger, mood, weight int) string {
	switch {
	case hunger < 15:
		return "melted"
	case hunger < 35:
		return "hungry"
	case mood < 30:
		return "sulky"
	case weight >= 75:
		return "chubby"
	case weight <= 25:
		return "fit"
	case hunger >= 60 && mood >= 60:
		return "happy"
	}
	return "normal"
}

// petWindowSQL / petLimitSQL は GetSlime の SQL に埋める定数
var (
	petWindowSQL = strconv.Itoa(petWindowMin)
	petLimitSQL  = strconv.Itoa(petLimit)
)

// Pet は休憩中の触れ合い（なでる・話しかける）。集中を終えてから petWindowMin 分の間に、petLimit 回まで。
// 休憩が延びないよう、回数と時間を絞っている。ごきげんが少しだけ増える
func Pet(userID string) (*Slime, error) {
	res, err := db.DB.Exec(`
		UPDATE slimes SET
			mood = LEAST(100, `+moodSQL+` + $2), mood_updated_at = NOW(),
			pets_since_done = pets_since_done + 1
		WHERE user_id = $1 AND pets_since_done < $3
			AND (SELECT MAX(completed_at) FROM pomodoro_logs l WHERE l.user_id = $1) >= NOW() - make_interval(mins => $4)
	`, userID, petMood, petLimit, petWindowMin)
	if err != nil {
		return nil, err
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return nil, ErrPetNotNow
	}
	return GetSlime(userID)
}
