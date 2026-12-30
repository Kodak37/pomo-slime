package model

import (
	"context"
	"errors"

	"pomodoro-slime/db"
)

type Outfit struct {
	ID          int    `json:"id"`
	Name        string `json:"name"`
	Description string `json:"description"`
	Cost        int    `json:"cost"`
	BodyColor   string `json:"bodyColor"`
	HatType     string `json:"hatType"`
	Owned       bool   `json:"owned"`
	Equipped    bool   `json:"equipped"`
}

func GetOutfits(ctx context.Context, userID string) ([]Outfit, error) {
	rows, err := db.DB.QueryContext(ctx, `
		SELECT o.id, o.name, o.description, o.cost, o.body_color, o.hat_type,
		       (uo.user_id IS NOT NULL) AS owned,
		       COALESCE(uo.equipped, FALSE) AS equipped
		FROM outfits o
		LEFT JOIN user_outfits uo ON uo.outfit_id = o.id AND uo.user_id = $1
		ORDER BY o.id
	`, userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var list []Outfit
	for rows.Next() {
		var o Outfit
		if err := rows.Scan(&o.ID, &o.Name, &o.Description, &o.Cost, &o.BodyColor, &o.HatType, &o.Owned, &o.Equipped); err != nil {
			return nil, err
		}
		list = append(list, o)
	}
	// 読む途中で DB との接続が切れたなどのエラーは、ここで分かる（#248）。
	// 見ないと、途中までの一覧が「全部」として返ってしまう
	if err := rows.Err(); err != nil {
		return nil, err
	}
	if list == nil {
		list = []Outfit{}
	}
	return list, nil
}

// ErrNotOwned は所持していないアイテムを操作しようとしたことを表す。
var ErrNotOwned = errors.New("not owned")

// EquipOutfit は所持している着せ替えを1つだけ装備する。
// 「全部外す → 1つ付ける」を1トランザクションで行い、未所持なら何も変えずに ErrNotOwned を返す。
// （以前は未所持IDを指定すると全部外れて何も着ていない状態になっていた）
func EquipOutfit(ctx context.Context, userID string, id int) ([]Outfit, error) {
	tx, err := db.DB.BeginTx(ctx, nil)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()

	// 以前コインで買ったものか、集中した回数で解放されたものなら着られる
	var owned bool
	var focusMin int // 解放に数える集中の分（#265）
	if err := tx.QueryRowContext(ctx, `
		SELECT EXISTS (SELECT 1 FROM user_outfits WHERE user_id = $1 AND outfit_id = $2),
			COALESCE((SELECT `+focusMinSQL+` FROM slimes WHERE user_id = $1), 0)
	`, userID, id).Scan(&owned, &focusMin); err != nil {
		return nil, err
	}
	if !owned && !outfitUnlocked(unlockUnits(focusMin), id) {
		return nil, ErrNotOwned
	}
	if !owned {
		if _, err := tx.ExecContext(ctx, `INSERT INTO user_outfits (user_id, outfit_id, equipped) VALUES ($1, $2, FALSE) ON CONFLICT DO NOTHING`, userID, id); err != nil {
			return nil, err
		}
	}
	if _, err := tx.ExecContext(ctx, `UPDATE user_outfits SET equipped = (outfit_id = $2) WHERE user_id = $1`, userID, id); err != nil {
		return nil, err
	}
	if err := tx.Commit(); err != nil {
		return nil, err
	}
	return GetOutfits(ctx, userID)
}
