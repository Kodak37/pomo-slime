package model

// 集中した量で増えていくもの（docs/VISION.md「機能の仕分け」2026-12-24）。
// コインで買う仕組みをやめ、「実際に集中した量」だけで解放する。サーバーが数えるので、ごまかせない。
// 数は「25分で1回分」（unlockUnits、#265）。以前は5分でも1回だったので、短く刻むほど早く増えた。
// id はそれぞれ furniture_catalog / outfits の id、テーマはフロントの THEMES の id と揃える。
// フロントの lib/unlocks.ts と同じ表かは frontend/src/sharedRules.test.ts が見る（#331）。片方だけ変えると CI が落ちる。

type unlockRule struct {
	At   int    // この回数に達したら解放
	ID   int    // 家具・着せ替えの id（テーマのときは 0）
	Key  string // テーマの id（家具・着せ替えのときは空）
	Name string // 「あと○回で△△」の表示用
}

// 家具: 少ない回数で最初の変化が見えるよう、はじめは間隔を短くしている
var furnitureUnlocks = []unlockRule{
	{At: 1, ID: 6, Name: "観葉植物"},
	{At: 3, ID: 4, Name: "ラグ"},
	{At: 6, ID: 1, Name: "木の机"},
	{At: 10, ID: 5, Name: "スタンドライト"},
	{At: 20, ID: 2, Name: "本棚"},
	{At: 35, ID: 3, Name: "カーテン付きの窓"},
	{At: 50, ID: 7, Name: "ぬいぐるみ"},
}

var outfitUnlocks = []unlockRule{
	{At: 0, ID: 1, Name: "デフォルト"},
	{At: 4, ID: 2, Name: "ブルーベリー"},
	{At: 8, ID: 3, Name: "サンゴ"},
	{At: 10, ID: 8, Name: "リボン"},
	{At: 15, ID: 4, Name: "ラベンダー"},
	{At: 20, ID: 9, Name: "ふたば"},
	{At: 25, ID: 5, Name: "おうじさま"},
	{At: 40, ID: 6, Name: "サンタ"},
	{At: 55, ID: 10, Name: "ねこみみ"},
	{At: 70, ID: 7, Name: "うちゅうじん"},
}

var themeUnlocks = []unlockRule{
	{At: 0, Key: "warm", Name: "暖かい部屋"},
	{At: 12, Key: "forest", Name: "夜の森"},
	{At: 30, Key: "ocean", Name: "海辺"},
	{At: 60, Key: "sakura", Name: "桜の部屋"},
	{At: 100, Key: "night", Name: "宇宙"},
}

// NextUnlock は、次に解放されるものと、そこまでの回数
type NextUnlock struct {
	At   int    `json:"at"`
	Kind string `json:"kind"` // furniture / outfit / theme
	Name string `json:"name"`
}

type Unlocks struct {
	Furniture []int       `json:"furniture"`
	Outfits   []int       `json:"outfits"`
	Themes    []string    `json:"themes"`
	Next      *NextUnlock `json:"next"` // すべて解放済みなら null
}

func unlocksFor(count int) Unlocks {
	u := Unlocks{Furniture: []int{}, Outfits: []int{}, Themes: []string{}}
	consider := func(kind string, r unlockRule) {
		if count >= r.At {
			return
		}
		if u.Next == nil || r.At < u.Next.At {
			u.Next = &NextUnlock{At: r.At, Kind: kind, Name: r.Name}
		}
	}
	for _, r := range furnitureUnlocks {
		if count >= r.At {
			u.Furniture = append(u.Furniture, r.ID)
		}
		consider("furniture", r)
	}
	for _, r := range outfitUnlocks {
		if count >= r.At {
			u.Outfits = append(u.Outfits, r.ID)
		}
		consider("outfit", r)
	}
	for _, r := range themeUnlocks {
		if count >= r.At {
			u.Themes = append(u.Themes, r.Key)
		}
		consider("theme", r)
	}
	return u
}

func outfitUnlocked(count, id int) bool {
	for _, r := range outfitUnlocks {
		if r.ID == id && count >= r.At {
			return true
		}
	}
	return false
}

func themeUnlocked(count int, key string) bool {
	for _, r := range themeUnlocks {
		if r.Key == key && count >= r.At {
			return true
		}
	}
	return false
}
