package model

import (
	"errors"
	"strings"
	"unicode"
	"unicode/utf8"
)

// スライムの名前の確かめ（#277）。画面は前後の空白を削って送るが、API を直接呼ばれても
// 見えない名前・表示が崩れる名前にならないように、サーバーでも確かめる。

// ErrInvalidName は名前として受け付けられないことを表す。
var ErrInvalidName = errors.New("invalid name")

// NameMaxRunes は名前の長さの上限（文字数）。
const NameMaxRunes = 20

// CleanName は前後の空白を削った名前を返す純粋関数。
// 正しくない UTF-8・制御文字（改行・タブを含む）・文字の向きを変える記号・幅0の文字があるとき、
// 削ったあと空のとき、20文字を超えるときは ErrInvalidName を返す。
func CleanName(s string) (string, error) {
	if !utf8.ValidString(s) {
		return "", ErrInvalidName
	}
	name := strings.TrimSpace(s)
	if name == "" || utf8.RuneCountInString(name) > NameMaxRunes {
		return "", ErrInvalidName
	}
	runes := []rune(name)
	for i, r := range runes {
		if r == '\u200D' {
			// 幅0の結合文字（ZWJ）は 👨‍👩‍👧 のような絵文字をつなぐのに使うので、
			// 見える文字どうしの間にあるときだけ通す
			if i == 0 || i == len(runes)-1 || !visibleJoinNeighbor(runes[i-1]) || !visibleJoinNeighbor(runes[i+1]) {
				return "", ErrInvalidName
			}
			continue
		}
		if badNameRune(r) {
			return "", ErrInvalidName
		}
	}
	return name, nil
}

// badNameRune は名前に入れてはいけない文字かどうか。
func badNameRune(r rune) bool {
	if unicode.IsControl(r) { // 改行・タブなど
		return true
	}
	switch {
	case r >= '\u202A' && r <= '\u202E', // 文字の向きを変える記号
		r >= '\u2066' && r <= '\u2069',
		r == '\u200E', r == '\u200F', r == '\u061C',
		r >= '\u200B' && r <= '\u200C', // 幅0の文字
		r == '\u2060', r == '\uFEFF',
		r == '\u2028', r == '\u2029': // 行・段落の区切り（見えない改行）
		return true
	}
	return false
}

// visibleJoinNeighbor は ZWJ のとなりに来てよい文字かどうか（空白・ZWJ・入れてはいけない文字でない）。
func visibleJoinNeighbor(r rune) bool {
	return r != '\u200D' && !unicode.IsSpace(r) && !badNameRune(r)
}
