package model

import "testing"

func TestCleanName(t *testing.T) {
	ok := []struct{ in, want string }{
		{"ぷるるん", "ぷるるん"},
		{"  スライム  ", "スライム"},
		{"\u3000ぷる\u3000", "ぷる"}, // 全角空白も前後なら削る
		{"ぷる ぷる", "ぷる ぷる"},       // 間の空白はそのまま
		{"Slime🍰", "Slime🍰"},
		{"👨‍👩‍👧", "👨‍👩‍👧"}, // ZWJ でつないだ絵文字
		{"❤️スラ", "❤️スラ"},   // 異体字セレクタ
		{"あいうえおかきくけこさしすせそたちつてと", "あいうえおかきくけこさしすせそたちつてと"}, // ちょうど20文字
	}
	for _, c := range ok {
		got, err := CleanName(c.in)
		if err != nil || got != c.want {
			t.Errorf("CleanName(%q) = %q, %v; want %q, nil", c.in, got, err, c.want)
		}
	}

	bad := []string{
		"",
		"   ",
		"\u3000\u3000",
		"ぷる\nるん",
		"ぷる\tるん",
		"\x00",
		"abc\u202Edef", // 向きを逆にする記号
		"abc\u2066def",
		"ぷる\u200Bるん", // 幅0の空白
		"\uFEFFぷる",
		"ぷる\u2028るん",
		"\u200D",
		"ぷる\u200D",
		"ぷる\u200D るん",
		"ab\xffcd", // 正しくない UTF-8
		"あいうえおかきくけこさしすせそたちつてとな", // 21文字
	}
	for _, in := range bad {
		if got, err := CleanName(in); err != ErrInvalidName {
			t.Errorf("CleanName(%q) = %q, %v; want ErrInvalidName", in, got, err)
		}
	}
}
