package model

import (
	"hash/fnv"
	"time"
)

// おきゃくさん（#136）: その日（日本時間）に GuestMinutes 分集中すると、その日だけ部屋におきゃくさんが来る。
// 「今日はもう1回やろう」の理由をタイマーに結びつける。会ったおきゃくさんはずかんに残る。
// 罰はなく、届かなかった日は来ないだけ。

// GuestMinutes はおきゃくさんが来る、その日の集中の分。25分×3回＝1日の作業の区切りとして無理のない量。
// 以前は「3回」だったので、5分を3回でも来ていた（#265）。分で数えれば、どう区切っても同じだけ集中すれば来る
const GuestMinutes = 3 * focusUnitMin

// Guests はおきゃくさんの一覧（フロントの art/guests.ts と同じ並び）
var Guests = []string{"bird", "cat", "turtle", "butterfly", "ghost", "snail"}

var jst = time.FixedZone("Asia/Tokyo", 9*60*60)

// guestFor は、その人のその日のおきゃくさんを返す。今日の集中（todayMin 分）が足りなければ空。
// 同じ日に何度開いても同じおきゃくさんにするため、ユーザーと日付から決める（DBに日ごとの記録を持たない）。
// 前の日に「実際に来た」おきゃくさんと同じにならないようにする（#335）
func guestFor(userID string, now time.Time, todayMin int) string {
	if todayMin < GuestMinutes {
		return ""
	}
	return visitorOfDay(userID, now.In(jst))
}

// guestLookbackDays は、前の日に来たおきゃくさんを決めるためにさかのぼる日数の上限。
// ふつうは2〜3日で決まる（下の visitorOfDay）。1年さかのぼっても決まらないことは、まず起きない
const guestLookbackDays = 366

// visitorOfDay は、その日に来るおきゃくさん（集中が足りたとき）を返す。
// きまり: その日の元の値（guestOfDay）が、前の日に来たおきゃくさんと同じなら次にずらす。
// 前の日に来たおきゃくさんは、そのまた前の日で変わるので、さかのぼって決める必要がある（#335）。
// 以前は前の日の「ずらす前の値」と比べていたので、ずらした先と次の日の元の値が重なると2日続けて同じになっていた。
//
// 何日もさかのぼらずに済むよう、n日前から「前の日はどれでもありうる」として、ありうるおきゃくさんの組を1日ずつ進める。
// 1日進めるごとに組は「元の値」と「その次」の2つ以下に縮み、前の日の組に元の値が入っていなければ1つに決まる。
// 1つに決まったら、それが本当にその日に来るおきゃくさん（本当の前の日の値も組の中にあるので）。
// 決まらなければ、もう1日前から数えなおす。どの日も同じ決め方なので、日をまたいでも答えがずれない
func visitorOfDay(userID string, day time.Time) string {
	for back := 1; back <= guestLookbackDays; back++ {
		possible := make(map[string]bool, len(Guests))
		for _, g := range Guests {
			possible[g] = true
		}
		for d := back; d >= 0; d-- {
			possible = nextVisitors(possible, guestOfDay(userID, day.AddDate(0, 0, -d)))
		}
		if len(possible) == 1 {
			for g := range possible {
				return g
			}
		}
	}
	// ここに来ることはまずない。来ても、その日の元の値を返す（同じ日なら何度開いても同じ）
	return guestOfDay(userID, day)
}

// nextVisitors は、前の日に来たおきゃくさんの候補（prev）から、その日に来る候補を返す
func nextVisitors(prev map[string]bool, base string) map[string]bool {
	next := make(map[string]bool, 2)
	for p := range prev {
		next[visitAfter(p, base)] = true
	}
	return next
}

// visitAfter は、前の日に prev が来たとき、元の値が base の日に来るおきゃくさん
func visitAfter(prev, base string) string {
	if base == prev {
		return Guests[(indexOf(base)+1)%len(Guests)]
	}
	return base
}

func guestOfDay(userID string, day time.Time) string {
	h := fnv.New32a()
	h.Write([]byte(userID + "|" + day.Format("2006-01-02")))
	return Guests[h.Sum32()%uint32(len(Guests))]
}

func indexOf(g string) int {
	for i, v := range Guests {
		if v == g {
			return i
		}
	}
	return 0
}
