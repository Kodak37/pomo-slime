package model

import (
	"context"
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

// 集中の量は「分」で数える（#265）。25分で1回分（docs/VISION.md「集中した分だけ効く」）。
// 以前は5分でも60分でも「1回」と数えていたので、短く刻むほど早く育ち、おきゃくさんも来た。
// おなか・ごきげん（focusFeed）はもともと分に比例していたので、育ち・おきゃくさん・解放も同じにそろえた。
// 1回の集中は5〜60分（ClampDuration）。記録の duration_min も同じ範囲だが、念のため60分で頭打ちにして数える
const focusUnitMin = 25

// sessionMinSQL は記録1件が何分の集中として数えられるか（pomodoro_logs の行で使う）
const sessionMinSQL = `LEAST(l.duration_min, 60)`

// 育ち（#139、docs/VISION.md「また開く理由」）。今の姿は、直近7日間（日本時間の日付）の世話の量と内訳で決まる。
// 古い日ほど軽く数える: 今日の1分は7点、昨日は6点 … 6日前は1点、7日前からは0点（点数＝分×日の重み）。
// 単純に7日分を足すと、1日にまとめてやった分が7日後に一度に抜け、何もしていない日に急に姿が落ちる。重みをつけて、なだらかに変わるようにした。
// 毎日25分なら 25×(7+6+…+1) = 700点。境目は「25分を1回」として数えていたころの 21回分・70回分と同じ
const (
	growthDays   = 7
	growthStage1 = 21 * focusUnitMin // これ以上で1段目（今日75分、または毎日25分弱）
	growthStage2 = 70 * focusUnitMin // これ以上で2段目（毎日50〜75分）
)

// 育ちの姿。いちばん下は「のんびり」。たまごに戻る・いなくなる、はない
const (
	GrowthNonbiri  = "nonbiri"  // のんびり
	GrowthMuscle   = "muscle"   // ムキムキ（トレーニングが半分以上）
	GrowthChubby   = "chubby"   // ぽっちゃり（ごはんが半分以上）
	GrowthBouncy   = "bouncy"   // ぴょんぴょん（あそぶが半分以上）
	GrowthRound    = "round"    // まんまる（どれも半分未満）
	GrowthGorigori = "gorigori" // ゴリゴリ（ムキムキの2段目）
	GrowthDossiri  = "dossiri"  // どっしり（ぽっちゃりの2段目）
	GrowthKirakira = "kirakira" // きらきら（ぴょんぴょんの2段目）
	GrowthKing     = "king"     // まんまるキング（まんまるの2段目）
)

// calcGrowth は、重みつきで数えた世話の点数（分×日の重み）（ごはん・あそぶ・トレーニング）から、育ちの姿を決める。
// 一番多い世話が全体の半分以上なら、その世話の姿。同点やどれも半分未満なら、まんまる
func calcGrowth(food, play, train int) string {
	total := food + play + train
	if total < growthStage1 {
		return GrowthNonbiri
	}
	kind := GrowthRound
	switch {
	case train*2 >= total && train > food && train > play:
		kind = GrowthMuscle
	case food*2 >= total && food > train && food > play:
		kind = GrowthChubby
	case play*2 >= total && play > food && play > train:
		kind = GrowthBouncy
	}
	if total < growthStage2 {
		return kind
	}
	return map[string]string{
		GrowthMuscle: GrowthGorigori, GrowthChubby: GrowthDossiri, GrowthBouncy: GrowthKirakira, GrowthRound: GrowthKing,
	}[kind]
}

// calcForm は今見えている姿。おなかやごきげんが空っぽに近いときは、育ちに関係なくその様子が出る
// （世話をすればすぐ戻る）。それ以外は育ちの姿
//   - melted: おなかがほぼ空（溶けてぺたんとなる。いなくなりはしない）
//   - hungry: おなかが空いている
//   - sulky: ごきげんが悪い
func calcForm(hunger, mood int, growth string) string {
	switch {
	case hunger < 15:
		return "melted"
	case hunger < 35:
		return "hungry"
	case mood < 30:
		return "sulky"
	}
	return growth
}

// growthSQL は、直近7日間の世話を重みつきで数える（GetSlime の FROM に LATERAL で付ける）。
// 日付は日本時間で区切る。1分あたり 今日=7点 … 6日前=1点。m_* は重みなしの分（明日の点数＝点数−分）
const growthSQL = `LEFT JOIN LATERAL (
	SELECT
		COALESCE(SUM(w * m) FILTER (WHERE care = 'food'), 0)  AS g_food,
		COALESCE(SUM(w * m) FILTER (WHERE care = 'play'), 0)  AS g_play,
		COALESCE(SUM(w * m) FILTER (WHERE care = 'train'), 0) AS g_train,
		COALESCE(SUM(m) FILTER (WHERE care = 'food'), 0)  AS m_food,
		COALESCE(SUM(m) FILTER (WHERE care = 'play'), 0)  AS m_play,
		COALESCE(SUM(m) FILTER (WHERE care = 'train'), 0) AS m_train
	FROM (
		SELECT care, ` + sessionMinSQL + ` AS m,
			7 - ((NOW() AT TIME ZONE 'Asia/Tokyo')::date - (l.completed_at AT TIME ZONE 'Asia/Tokyo')::date) AS w
		FROM pomodoro_logs l
		WHERE l.user_id = s.user_id AND l.completed_at >= NOW() - INTERVAL '8 days'
	) x WHERE w BETWEEN 1 AND 7
) g ON TRUE`

// petWindowSQL / petLimitSQL は GetSlime の SQL に埋める定数
var (
	petWindowSQL = strconv.Itoa(petWindowMin)
	petLimitSQL  = strconv.Itoa(petLimit)
)

// Pet は休憩中の触れ合い（なでる・話しかける）。集中を終えてから petWindowMin 分の間に、petLimit 回まで。
// 休憩が延びないよう、回数と時間を絞っている。ごきげんが少しだけ増える。
// 次の集中を始めていたら断る（集中中はタイマーだけ、docs/VISION.md。別の端末で始めたときも、#328）。
// 途中でやめた回は CancelPomodoro が開始の記録を消すので、休憩の残り時間はまた触れ合える
func Pet(ctx context.Context, userID string) (*Slime, error) {
	res, err := db.DB.ExecContext(ctx, `
		UPDATE slimes SET
			mood = LEAST(100, `+moodSQL+` + $2), mood_updated_at = NOW(),
			pets_since_done = pets_since_done + 1
		WHERE user_id = $1 AND pets_since_done < $3 AND pomodoro_started_at IS NULL
			AND (SELECT MAX(completed_at) FROM pomodoro_logs l WHERE l.user_id = $1) >= NOW() - make_interval(mins => $4)
	`, userID, petMood, petLimit, petWindowMin)
	if err != nil {
		return nil, err
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return nil, ErrPetNotNow
	}
	return GetSlime(ctx, userID)
}
