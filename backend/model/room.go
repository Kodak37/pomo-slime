package model

import (
	"context"
	"database/sql"
	"errors"

	"pomodoro-slime/db"
)

// ErrUnknownTheme は存在しない部屋テーマが指定されたことを表す。
var ErrUnknownTheme = errors.New("unknown theme")

// ErrLocked は、集中した回数がまだ足りず解放されていないものを選ぼうとしたことを表す。
var ErrLocked = errors.New("locked")

// knownTheme は、そういう部屋テーマがあるか。テーマの一覧は unlocks.go の themeUnlocks の1か所だけに置く（#331）。
// フロントの RoomSettings.tsx の THEMES と同じかは、frontend/src/sharedRules.test.ts が見る
func knownTheme(key string) bool {
	for _, r := range themeUnlocks {
		if r.Key == key {
			return true
		}
	}
	return false
}

type RoomSettings struct {
	Theme string `json:"theme"`
}

func GetRoomSettings(ctx context.Context, userID string) (*RoomSettings, error) {
	var theme string
	err := db.DB.QueryRowContext(ctx, `SELECT theme FROM room_settings WHERE user_id = $1`, userID).Scan(&theme)
	if errors.Is(err, sql.ErrNoRows) {
		// 初回：デフォルト値を返す
		return &RoomSettings{Theme: "warm"}, nil
	}
	if err != nil {
		// DB に届かない・時間切れのときまで「初めて」として扱わない（#313）
		return nil, err
	}
	return &RoomSettings{Theme: theme}, nil
}

func UpdateRoomTheme(ctx context.Context, userID, theme string) (*RoomSettings, error) {
	if !knownTheme(theme) {
		return nil, ErrUnknownTheme
	}
	// 集中した回数で解放されたテーマか、いま使っているテーマだけ選べる（以前選んだテーマは使い続けられる）
	// まだスライムを開いていない人（slimes に行がない）は、ほかの書きこむ道と同じく sql.ErrNoRows
	// （404 not_found）で断る。前はスライムのいない人のテーマが保存されていた（#342）
	var focusMin sql.NullInt64 // 解放に数える集中の分（#265）。行がなければ NULL
	var current string
	if err := db.DB.QueryRowContext(ctx, `
		SELECT (SELECT `+focusMinSQL+` FROM slimes WHERE user_id = $1),
			COALESCE((SELECT theme FROM room_settings WHERE user_id = $1), 'warm')
	`, userID).Scan(&focusMin, &current); err != nil {
		return nil, err
	}
	if !focusMin.Valid {
		return nil, sql.ErrNoRows
	}
	if theme != current && !themeUnlocked(unlockUnits(int(focusMin.Int64)), theme) {
		return nil, ErrLocked
	}
	_, err := db.DB.ExecContext(ctx, `
		INSERT INTO room_settings (user_id, theme) VALUES ($1, $2)
		ON CONFLICT (user_id) DO UPDATE SET theme = $2
	`, userID, theme)
	if err != nil {
		return nil, err
	}
	return GetRoomSettings(ctx, userID)
}
