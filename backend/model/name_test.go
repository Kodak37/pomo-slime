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
		{"❤️", "❤️"},       // 異体字セレクタがついた絵文字1つ（#327）
		{"\U0001F3F4\U000E0067\U000E0062\U000E0065\U000E006E\U000E0067\U000E007F", "\U0001F3F4\U000E0067\U000E0062\U000E0065\U000E006E\U000E0067\U000E007F"}, // 地域の旗（U+E0020〜 の文字を使う）
		{"ぷる\u00ADるん", "ぷる\u00ADるん"}, // 見える文字があれば、見えない文字がまざっていても通す
		{"\u3164ぷる", "\u3164ぷる"},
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
	// 見える文字が1つもない名前（#327）。どれも1文字だけで、空白とまぜても断る
	invisible := []rune{
		'\u3164', '\u115F', '\u1160', '\uFFA0', '\u034F', // ハングルのフィラーなど（Other_Default_Ignorable_Code_Point）
		'\u00AD', '\u180E', '\u2061', '\u206A', '\U000E0001', '\U000E0020', // 書式の文字（Cf）
		'\uFE0F', // 異体字セレクタ
		'\u2800', // 点字の空白
	}
	if len(invisible) != 13 {
		t.Fatalf("invisible has %d runes; want 13", len(invisible))
	}
	for _, r := range invisible {
		bad = append(bad, string(r), string(r)+" "+string(r))
	}
	bad = append(bad, "\u3164\u3164\u3164", "\u2800 \u00AD")

	for _, in := range bad {
		if got, err := CleanName(in); err != ErrInvalidName {
			t.Errorf("CleanName(%q) = %q, %v; want ErrInvalidName", in, got, err)
		}
	}
}
