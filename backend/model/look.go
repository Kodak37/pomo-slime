package model

import (
	"context"
	"database/sql"
	"errors"
	"math"

	"pomodoro-slime/db"
)

// 見た目（#121）。以前は「着せ替え」を1つ選ぶと、からだの色と帽子が一緒に決まっていた
// （おうかんを選ぶと必ず金色のからだになる）。今は部位ごとに別々に選ぶ。
//   - からだの色: outfits の色（1〜7）
//   - 頭の星の色: 0 = もとのきいろ、1〜7 = その着せ替えの色
//   - あたま:     0 = なし、帽子のある着せ替え（おうかん・サンタ・ヘルメット）の id
// どれも、その着せ替えを持っている（以前コインで買った）か、集中した回数で解放されていれば選べる。
// 着せ替えの一覧（outfits / user_outfits）とその解放はそのまま使い、データは消さない。

type Look struct {
	Body      int    `json:"body"`
	Star      int    `json:"star"`
	Hat       int    `json:"hat"`
	BodyColor string `json:"bodyColor"`
	StarColor string `json:"starColor"` // もとのきいろなら空
	HatType   string `json:"hatType"`   // なしなら "none"
}

// ErrUnknownLook は、ない色・ない帽子を選ぼうとしたことを表す
var ErrUnknownLook = errors.New("unknown look")

// GetLook は今の見た目を返す。まだ部位ごとに選んだことがなければ、これまで着ていた着せ替えから決める
// （着ていた着せ替えの色をからだに、帽子があればあたまに。星はもとのまま）。
// まだスライムを開いていない人（slimes に行がない）にも、GET /api/room と同じように初めの見た目を返す（#342）。
// 前は行がないと 404 not_found になり、初めての人は開いた瞬間に /api/slime より先に着くと 404 になっていた
func GetLook(ctx context.Context, userID string) (*Look, error) {
	l := &Look{}
	var hat sql.NullString
	err := db.DB.QueryRowContext(ctx, `
		WITH eq AS (
			SELECT o.id, o.hat_type FROM user_outfits uo JOIN outfits o ON o.id = uo.outfit_id
			WHERE uo.user_id = $1 AND uo.equipped LIMIT 1
		)
		SELECT
			COALESCE(s.look_body, (SELECT id FROM eq), 1),
			COALESCE(s.look_star, 0),
			COALESCE(s.look_hat, (SELECT CASE WHEN hat_type <> 'none' THEN id ELSE 0 END FROM eq), 0)
		FROM (SELECT $1::text AS user_id) u LEFT JOIN slimes s ON s.user_id = u.user_id
	`, userID).Scan(&l.Body, &l.Star, &l.Hat)
	if err != nil {
		return nil, err
	}
	if err := db.DB.QueryRowContext(ctx, `SELECT body_color FROM outfits WHERE id = $1`, l.Body).Scan(&l.BodyColor); err != nil {
		return nil, err
	}
	if l.Star != 0 {
		if err := db.DB.QueryRowContext(ctx, `SELECT body_color FROM outfits WHERE id = $1`, l.Star).Scan(&l.StarColor); err != nil {
			return nil, err
		}
	}
	l.HatType = "none"
	if l.Hat != 0 {
		if err := db.DB.QueryRowContext(ctx, `SELECT hat_type FROM outfits WHERE id = $1`, l.Hat).Scan(&hat); err != nil {
			return nil, err
		}
		l.HatType = hat.String
	}
	return l, nil
}

// SetLook は部位ごとの見た目を決める。1つでも選べないものがあれば何も変えずにエラーを返す
func SetLook(ctx context.Context, userID string, body, star, hat int) (*Look, error) {
	// outfits.id は INTEGER（32ビット）。入らない大きな数で比べると DB に断られて 500 になっていたので、
	// DB に聞く前に「ない見た目」として断る（#326）
	for _, id := range []int{body, star, hat} {
		if id > math.MaxInt32 {
			return nil, ErrUnknownLook
		}
	}
	tx, err := db.DB.BeginTx(ctx, nil)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()

	var focusMin int // 解放に数える集中の分（#265）
	if err := tx.QueryRowContext(ctx, `SELECT `+focusMinSQL+` FROM slimes WHERE user_id = $1 FOR UPDATE`, userID).Scan(&focusMin); err != nil {
		return nil, err
	}
	// usable は、その着せ替えがあって、持っているか解放されているか。hatOnly なら帽子のあるものだけ
	usable := func(id int, hatOnly bool) error {
		var hatType string
		var owned bool
		err := tx.QueryRowContext(ctx, `
			SELECT o.hat_type, EXISTS (SELECT 1 FROM user_outfits WHERE user_id = $1 AND outfit_id = o.id)
			FROM outfits o WHERE o.id = $2
		`, userID, id).Scan(&hatType, &owned)
		if errors.Is(err, sql.ErrNoRows) || (err == nil && hatOnly && hatType == "none") {
			return ErrUnknownLook
		}
		if err != nil {
			return err
		}
		if !owned && !outfitUnlocked(unlockUnits(focusMin), id) {
			return ErrNotOwned
		}
		return nil
	}
	if err := usable(body, false); err != nil {
		return nil, err
	}
	if star != 0 {
		if err := usable(star, false); err != nil {
			return nil, err
		}
	}
	if hat != 0 {
		if err := usable(hat, true); err != nil {
			return nil, err
		}
	}
	if _, err := tx.ExecContext(ctx, `UPDATE slimes SET look_body = $2, look_star = $3, look_hat = $4, updated_at = NOW() WHERE user_id = $1`,
		userID, body, star, hat); err != nil {
		return nil, err
	}
	if err := tx.Commit(); err != nil {
		return nil, err
	}
	return GetLook(ctx, userID)
}
