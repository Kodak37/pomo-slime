// scripts/gen_slime_forms.py が書き出す。手で直さない
// 状態ごとの絵（public/slime/forms/*.gif、160×128）での、頭のてっぺん（高さに対する割合）と頭の中心（幅に対する割合）
export const FORM_GIF_SIZE = { w: 160, h: 128 }
export const FORM_HEAD: Record<string, { headTop: number; headCenterX: number }> = {
  "normal": {
    "headTop": 0.1797,
    "headCenterX": 0.5
  },
  "melted": {
    "headTop": 0.5469,
    "headCenterX": 0.4969
  },
  "hungry": {
    "headTop": 0.3125,
    "headCenterX": 0.5
  },
  "chubby": {
    "headTop": 0.2109,
    "headCenterX": 0.4969
  },
  "fit": {
    "headTop": 0.1406,
    "headCenterX": 0.5
  },
  "sulky": {
    "headTop": 0.25,
    "headCenterX": 0.5031
  },
  "nonbiri": {
    "headTop": 0.2188,
    "headCenterX": 0.4969
  },
  "muscle": {
    "headTop": 0.1562,
    "headCenterX": 0.5
  },
  "gorigori": {
    "headTop": 0.125,
    "headCenterX": 0.4969
  },
  "dossiri": {
    "headTop": 0.25,
    "headCenterX": 0.4969
  },
  "bouncy": {
    "headTop": 0.1094,
    "headCenterX": 0.5
  },
  "kirakira": {
    "headTop": 0.1016,
    "headCenterX": 0.5
  },
  "round": {
    "headTop": 0.25,
    "headCenterX": 0.5
  },
  "king": {
    "headTop": 0.1953,
    "headCenterX": 0.4969
  }
}
