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
	// 読む途中で DB との接続が切れたなどのエラーは、ここで分かる。
	// 見ないと、途中までの一覧が「全部」として返ってしまう
	if err := rows.Err(); err != nil {
		return nil, err
	}
	if list == nil {
		list = []Outfit{}
	}
	return list, nil
}

// ErrNotOwned は、持っておらず解放もされていない着せ替えを選ぼうとしたことを表す。
var ErrNotOwned = errors.New("not owned")
