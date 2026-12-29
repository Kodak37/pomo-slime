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
// 前の日と同じにならないよう、前の日のおきゃくさんを避ける
func guestFor(userID string, now time.Time, todayMin int) string {
	if todayMin < GuestMinutes {
		return ""
	}
	day := now.In(jst)
	today := guestOfDay(userID, day)
	if today == guestOfDay(userID, day.AddDate(0, 0, -1)) {
		return Guests[(indexOf(today)+1)%len(Guests)]
	}
	return today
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
