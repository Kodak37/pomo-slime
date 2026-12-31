package model

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"strings"
	"testing"
	"time"

	"pomodoro-slime/db"
)

// ひとこと送る（#154）: 種類と本文を確かめ、連投を止める
func TestFeedback(t *testing.T) {
	setupDB(t)
	uid := newTestUser(t)

	if err := SendFeedback(context.Background(), uid, "bug", "  ずかんが固まる  ", "ホーム", "test-agent"); err != nil {
		t.Fatal(err)
	}
	for _, c := range []struct{ kind, msg string }{
		{"spam", "知らない種類"},
		{"idea", "   "},
		{"idea", strings.Repeat("あ", FeedbackMaxRunes+1)},
	} {
		if err := SendFeedback(context.Background(), uid, c.kind, c.msg, "", ""); err != ErrInvalidFeedback {
			t.Fatalf("%q は受け付けないはず: %v", c.kind, err)
		}
	}
	if err := SendFeedback(context.Background(), uid, "idea", strings.Repeat("あ", FeedbackMaxRunes), "", ""); err != nil {
		t.Fatalf("上限ちょうどは受け付けるはず: %v", err)
	}
	all, err := ListFeedback(context.Background(), 1000)
	if err != nil {
		t.Fatal(err)
	}
	// 同じDBにほかのテストの分も残っているので、この人の分だけ見る
	var list []Feedback
	for _, f := range all {
		if f.UserID == uid {
			list = append(list, f)
		}
	}
	if len(list) != 2 || list[1].Message != "ずかんが固まる" || list[1].Page != "ホーム" {
		t.Fatalf("前後の空白を除いて保存されるはず: %+v", list)
	}

	// 1時間に5件まで
	for i := 0; i < 3; i++ {
		if err := SendFeedback(context.Background(), uid, "other", "まだ送れる", "", ""); err != nil {
			t.Fatalf("%d件目は送れるはず: %v", i+3, err)
		}
	}
	if err := SendFeedback(context.Background(), uid, "other", "6件目", "", ""); err != ErrTooMany {
		t.Fatalf("1時間に6件目は止めるはず: %v", err)
	}
	// 1時間より前の分は、1時間の数には入らない（1日の数には入る）
	if _, err := db.DB.Exec(`UPDATE feedback SET created_at = NOW() - INTERVAL '2 hours' WHERE user_id = $1`, uid); err != nil {
		t.Fatal(err)
	}
	if err := SendFeedback(context.Background(), uid, "other", "2時間たった", "", ""); err != nil {
		t.Fatalf("時間がたてば送れるはず: %v", err)
	}

	if err := SetFeedbackDone(context.Background(), list[0].ID, true); err != nil {
		t.Fatal(err)
	}
	var done bool
	if err := db.DB.QueryRow(`SELECT done FROM feedback WHERE id = $1`, list[0].ID).Scan(&done); err != nil || !done {
		t.Fatalf("印が付くはず: done=%v err=%v", done, err)
	}
	// ない番号は sql.ErrNoRows（ハンドラーで 404 not_found になる、#338）
	if err := SetFeedbackDone(context.Background(), 999999999, true); !errors.Is(err, sql.ErrNoRows) {
		t.Fatalf("ない番号は sql.ErrNoRows のはず: %v", err)
	}
}

// DB に入らない文字（#326）: 本文・page の NUL は 400 になる ErrInvalidFeedback で断り、
// User-Agent の読めないバイトと NUL は落として保存する（前はどれも DB に断られて 500 internal だった）
func TestFeedbackBadBytes(t *testing.T) {
	setupDB(t)
	uid := newTestUser(t)
	ctx := context.Background()

	if err := SendFeedback(ctx, uid, "bug", "a\x00b", "", ""); err != ErrInvalidFeedback {
		t.Fatalf("本文の NUL は ErrInvalidFeedback のはず: %v", err)
	}
	if err := SendFeedback(ctx, uid, "bug", "ふつうの本文", "ホー\x00ム", ""); err != ErrInvalidFeedback {
		t.Fatalf("page の NUL は ErrInvalidFeedback のはず: %v", err)
	}
	if err := SendFeedback(ctx, uid, "bug", "端末の情報がこわれている", "ホーム", "Mozilla\xff\xfe/5.0\x00 (test)"); err != nil {
		t.Fatalf("User-Agent が読めなくても送れるはず: %v", err)
	}
	var ua string
	if err := db.DB.QueryRow(`SELECT user_agent FROM feedback WHERE user_id = $1`, uid).Scan(&ua); err != nil {
		t.Fatal(err)
	}
	if ua != "Mozilla/5.0 (test)" {
		t.Fatalf("読めないバイトと NUL を落として保存するはず: %q", ua)
	}
}

// cleanUserAgent は DB を使わずに確かめられる。300 文字に切るのは、落としたあと
func TestCleanUserAgent(t *testing.T) {
	for in, want := range map[string]string{
		"Mozilla/5.0":            "Mozilla/5.0",
		"a\xffb":                 "ab",
		"a\x00b":                 "ab",
		"日本語\xe3\x81":            "日本語", // 途中で切れた UTF-8
		strings.Repeat("あ", 301): strings.Repeat("あ", 300),
	} {
		if got := cleanUserAgent(in); got != want {
			t.Errorf("cleanUserAgent(%q) = %q, want %q", in, got, want)
		}
	}
}

// 同時に送っても連投の上限（1時間に5件）を超えない（#333）。
// スライムを開いたことがある人（slimes に行がある）と、まだ開いていない人（行がない）の両方で確かめる。
// 前は slimes の行のロックで順番にしていたので、行がない人は6〜8件保存されることがあった。
// 今は行がない人の声は1件も保存されず、どれも sql.ErrNoRows（404 not_found）になる（#342）
func TestFeedbackLimitUnderConcurrency(t *testing.T) {
	setupDB(t)
	ctx := context.Background()
	countRows := func(table, uid string) int {
		t.Helper()
		var n int
		if err := db.DB.QueryRow(`SELECT COUNT(*) FROM `+table+` WHERE user_id = $1`, uid).Scan(&n); err != nil {
			t.Fatal(err)
		}
		return n
	}
	for _, hasSlime := range []bool{true, false} {
		// 1回だと重ならないこともあるので、何人かで試す
		for i := 0; i < 5; i++ {
			var uid string
			if hasSlime {
				uid = newTestUser(t)
			} else {
				uid = fmt.Sprintf("test-noslime-%d", time.Now().UnixNano())
			}
			t.Cleanup(func() { db.DB.Exec(`DELETE FROM feedback WHERE user_id = $1`, uid) })

			want := 0
			if hasSlime {
				want = feedbackPerHour
			}
			ok := concurrently(12, func() error { return SendFeedback(ctx, uid, "other", "同時に送る", "", "") })
			if n := countRows("feedback", uid); ok != want || n != want {
				t.Fatalf("slimes の行あり=%v: 12件同時に送って 成功=%d 保存=%d, want %d", hasSlime, ok, n, want)
			}
			if got := countRows("slimes", uid) == 1; got != hasSlime {
				t.Fatalf("slimes の行あり=%v のはずが %v", hasSlime, got)
			}
		}
	}
}
