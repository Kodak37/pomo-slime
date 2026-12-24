package model

import "testing"

func TestUnlocksFor(t *testing.T) {
	u := unlocksFor(0)
	if len(u.Furniture) != 0 || len(u.Outfits) != 1 || len(u.Themes) != 1 {
		t.Fatalf("0回: 家具なし・着せ替えとテーマは最初の1つだけのはず: %+v", u)
	}
	if u.Next == nil || u.Next.At != 1 || u.Next.Kind != "furniture" {
		t.Fatalf("0回の次は1回目の家具のはず: %+v", u.Next)
	}

	u = unlocksFor(10)
	if len(u.Furniture) != 4 { // 1・3・6・10回
		t.Fatalf("10回で家具4つのはず: %v", u.Furniture)
	}
	if u.Next == nil || u.Next.At != 12 || u.Next.Kind != "theme" {
		t.Fatalf("10回の次は12回のテーマのはず: %+v", u.Next)
	}

	u = unlocksFor(1000)
	if u.Next != nil {
		t.Fatalf("全部解放したら次はないはず: %+v", u.Next)
	}
	if len(u.Furniture) != len(furnitureUnlocks) || len(u.Outfits) != len(outfitUnlocks) || len(u.Themes) != len(themeUnlocks) {
		t.Fatalf("全部解放されているはず: %+v", u)
	}
}

func TestUnlockedChecks(t *testing.T) {
	if outfitUnlocked(3, 2) || !outfitUnlocked(4, 2) {
		t.Fatal("ブルーベリー（id 2）は4回で解放")
	}
	if themeUnlocked(11, "forest") || !themeUnlocked(12, "forest") {
		t.Fatal("夜の森は12回で解放")
	}
	if themeUnlocked(1000, "unknown") {
		t.Fatal("知らないテーマは解放しない")
	}
}
