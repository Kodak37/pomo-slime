package model

import (
	"context"
	"database/sql"
	"errors"
	"strings"
	"time"
	"unicode/utf8"

	"pomodoro-slime/db"
)

// ひとこと送る（#154）: アプリの中から感想・不具合を送る。GitHub を知らない人でも送れるように、アプリのDBに保存する。
// 読めるのは管理者（環境変数 ADMIN_EMAILS に書いたメールアドレスの人）だけ

// ErrTooMany は短い間に送りすぎたことを表す（連投の防止）。
var ErrTooMany = errors.New("too many")

// ErrInvalidFeedback は種類や本文が受け付けられないことを表す。
var ErrInvalidFeedback = errors.New("invalid feedback")

const (
	FeedbackMaxRunes = 1000 // 本文の長さの上限（文字数）
	feedbackPerHour  = 5    // 1時間に送れる件数
	feedbackPerDay   = 20   // 1日（24時間）に送れる件数
)

var feedbackKinds = map[string]bool{"bug": true, "idea": true, "other": true}

type Feedback struct {
	ID        int64     `json:"id"`
	UserID    string    `json:"userId"`
	Name      string    `json:"name"` // 送った人のスライムの名前（だれからか分かるように）
	Kind      string    `json:"kind"`
	Message   string    `json:"message"`
	Page      string    `json:"page"`
	UserAgent string    `json:"userAgent"`
	Done      bool      `json:"done"`
	CreatedAt time.Time `json:"createdAt"`
}

// cut は文字列を n 文字までにする（端末の情報など、本文以外は長くても切って受け付ける）
func cut(s string, n int) string {
	if utf8.RuneCountInString(s) <= n {
		return s
	}
	return string([]rune(s)[:n])
}

// validFeedback は種類と本文を確かめ、前後の空白を除いた本文を返す。
// 本文と page に NUL（文字コード0）があれば断る。PostgreSQL の文字列には NUL を入れられず、
// そのまま INSERT すると DB に断られて 500 になっていた（#326）
func validFeedback(kind, message, page string) (string, error) {
	msg := strings.TrimSpace(message)
	if !feedbackKinds[kind] || msg == "" || utf8.RuneCountInString(msg) > FeedbackMaxRunes ||
		strings.ContainsRune(msg, 0) || strings.ContainsRune(page, 0) {
		return "", ErrInvalidFeedback
	}
	return msg, nil
}

// cleanUserAgent は端末の情報（User-Agent）を DB に入れられる形にする。本人が打つものではないので断らず、
// UTF-8 として読めないバイトと NUL を落として保存する（#326）。そのあと 300 文字までに切る
func cleanUserAgent(ua string) string {
	ua = strings.ToValidUTF8(ua, "")
	ua = strings.ReplaceAll(ua, "\x00", "")
	return cut(ua, 300)
}

// feedbackLockClass は、ひとことの連投判定に使う advisory lock の1つ目の鍵（ほかの用途の鍵とぶつからないための印）
const feedbackLockClass = 154

// SendFeedback は感想・不具合を保存する。連投の判定と保存は1つのトランザクションで行い、
// 同じ人の同時の送信は、ユーザーごとの advisory lock（pg_advisory_xact_lock）で順番にする（同時に送って上限をすり抜けないように）。
// 前は slimes の行を FOR UPDATE でロックしていたが、まだスライムを開いていない人は行がなく、何もロックされずに
// 5件を超えて保存されることがあった（#333）。advisory lock は行がなくても効き、トランザクションが終わると外れる。
// 鍵の2つ目は user_id の hashtext。ちがう人の鍵がたまたま同じになっても、その2人の送信が順番になるだけ。
// まだスライムを開いていない人（slimes に行がない）は、ほかの書きこむ道と同じく sql.ErrNoRows（404 not_found）で断る（#342）。
// 前はスライムのいない人の声も保存されていた
func SendFeedback(ctx context.Context, userID, kind, message, page, userAgent string) error {
	msg, err := validFeedback(kind, message, page)
	if err != nil {
		return err
	}
	tx, err := db.DB.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if _, err := tx.ExecContext(ctx, `SELECT pg_advisory_xact_lock($1, hashtext($2))`, feedbackLockClass, userID); err != nil {
		return err
	}
	var hasSlime bool
	if err := tx.QueryRowContext(ctx, `SELECT EXISTS (SELECT 1 FROM slimes WHERE user_id = $1)`, userID).Scan(&hasSlime); err != nil {
		return err
	}
	if !hasSlime {
		return sql.ErrNoRows
	}
	var hour, day int
	if err := tx.QueryRowContext(ctx, `
		SELECT COUNT(*) FILTER (WHERE created_at >= NOW() - INTERVAL '1 hour'), COUNT(*)
		FROM feedback WHERE user_id = $1 AND created_at >= NOW() - INTERVAL '24 hours'
	`, userID).Scan(&hour, &day); err != nil {
		return err
	}
	if hour >= feedbackPerHour || day >= feedbackPerDay {
		return ErrTooMany
	}
	if _, err := tx.ExecContext(ctx, `INSERT INTO feedback (user_id, kind, message, page, user_agent) VALUES ($1, $2, $3, $4, $5)`,
		userID, kind, msg, cut(page, 60), cleanUserAgent(userAgent)); err != nil {
		return err
	}
	return tx.Commit()
}

// ListFeedback は届いた声を新しい順に返す（管理者用）。まだ対応していないものを先に
func ListFeedback(ctx context.Context, limit int) ([]Feedback, error) {
	rows, err := db.DB.QueryContext(ctx, `
		SELECT f.id, f.user_id, COALESCE(s.name, ''), f.kind, f.message, f.page, f.user_agent, f.done, f.created_at
		FROM feedback f LEFT JOIN slimes s ON s.user_id = f.user_id
		ORDER BY f.done, f.created_at DESC LIMIT $1
	`, limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	list := []Feedback{}
	for rows.Next() {
		var f Feedback
		if err := rows.Scan(&f.ID, &f.UserID, &f.Name, &f.Kind, &f.Message, &f.Page, &f.UserAgent, &f.Done, &f.CreatedAt); err != nil {
			return nil, err
		}
		list = append(list, f)
	}
	return list, rows.Err()
}

// SetFeedbackDone は対応したかどうかの印を付ける（管理者用）。
// その番号の声がないときは sql.ErrNoRows を返す（ハンドラーで 404 not_found になる、#338）
func SetFeedbackDone(ctx context.Context, id int64, done bool) error {
	res, err := db.DB.ExecContext(ctx, `UPDATE feedback SET done = $2 WHERE id = $1`, id, done)
	if err != nil {
		return err
	}
	n, err := res.RowsAffected()
	if err != nil {
		return err
	}
	if n == 0 {
		return sql.ErrNoRows
	}
	return nil
}
