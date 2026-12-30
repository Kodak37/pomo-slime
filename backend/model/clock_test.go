package model

import (
	"go/ast"
	"go/parser"
	"go/token"
	"testing"
)

// 集中の開始・「今日」の分は DB の時計（NOW()）で記録しているので、
// 終える判定（canComplete）とおきゃくさんの日付（guestFor）に渡す「今」も DB の時計にする（#343）。
// サーバーの時計（time.Now()）を混ぜると、2つの時計のずれの分だけ判定や日付がずれる。
// ここに挙げたファイルで time.Now を呼んでいたら落とす
func TestModelUsesDBClock(t *testing.T) {
	for _, file := range []string{"slime.go", "guest.go"} {
		fset := token.NewFileSet()
		f, err := parser.ParseFile(fset, file, nil, 0)
		if err != nil {
			t.Fatal(err)
		}
		ast.Inspect(f, func(n ast.Node) bool {
			sel, ok := n.(*ast.SelectorExpr)
			if !ok {
				return true
			}
			if x, ok := sel.X.(*ast.Ident); ok && x.Name == "time" && (sel.Sel.Name == "Now" || sel.Sel.Name == "Since") {
				t.Errorf("%s: time.%s を使っている。今の時刻は SQL の NOW() で一緒に読む（#343）", fset.Position(sel.Pos()), sel.Sel.Name)
			}
			return true
		})
	}
}
