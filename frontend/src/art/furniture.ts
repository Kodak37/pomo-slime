// 家具のドット絵（自作）。1文字が1ドット、'.' は透明。
// 家具ごとに決まった形（縦横の比）を持ち、部屋では「1ドット＝部屋の高さの UNIT%」の同じ縮尺で置く。
// 以前は絵文字を拡大縮小していたため、横長・縦長の家具らしい形にできなかった（#44）

/** 1ドットの高さ（部屋の高さに対する%）。スライム（約15%）と並んで不自然でない縮尺 */
export const UNIT = 0.9

export type Art = {
  rows: string[]
  colors: Record<string, string>
  /** 窓など、伸び縮みしても自然なものだけ true（大きさを変えられる） */
  stretch?: boolean
}

const OUTLINE = '#2a1606'
const WOOD = { a: '#c8874a', b: '#9a5f2e', c: '#6b3c1a', d: OUTLINE }

// カタログの id（backend/db/db.go の furniture_catalog）ごとの絵
export const FURNITURE_ART: Record<number, Art> = {
  // 木の机: 天板と、右側に引き出し2段
  1: {
    colors: { ...WOOD, k: '#f2d08a' },
    rows: [
      'dddddddddddddddddddddddd',
      'daaaaaaaaaaaaaaaaaaaaaad',
      'dbbbbbbbbbbbbbbbbbbbbbbd',
      'dddddddddddddddddddddddd',
      '.dcd..........dbbbbbbbd.',
      '.dcd..........dbbbkbbbd.',
      '.dcd..........dbbbbbbbd.',
      '.dcd..........ddddddddd.',
      '.dcd..........dbbbbbbbd.',
      '.dcd..........dbbbkbbbd.',
      '.dcd..........dbbbbbbbd.',
      '.dcd..........dcccccccd.',
      '.dcd..........dcd...dcd.',
      '.ddd..........ddd...ddd.',
    ],
  },
  // 本棚: 3段の本と、下に扉つきの棚
  2: {
    colors: { ...WOOD, e: '#3a2210', r: '#b8433a', g: '#4f7a3a', u: '#3a5a8a', y: '#d8a23a', k: '#f2d08a' },
    rows: [
      'dddddddddddddddd',
      'dbbbbbbbbbbbbbbd',
      ...[
        'eruueggeyeue',
        'rruueggyyeuu',
        'rruueggyyeuu',
        'rruueggyyeuu',
        'bbbbbbbbbbbb',
        'geyyeuurggee',
        'gyyyeuurrgge',
        'gyyyeuurrgge',
        'gyyyeuurrgge',
        'bbbbbbbbbbbb',
        'uureeeeegyye',
        'uurreeggyyyr',
        'uurreeggyyyr',
        'uurreeggyyyr',
        'bbbbbbbbbbbb',
        'cccccddccccc',
        'ccckcddckccc',
        'cccccddccccc',
      ].map(r => `db${r}bd`),
      'dbbbbbbbbbbbbbbd',
      'ddd..........ddd',
    ],
  },
  // カーテン付きの窓: 伸び縮みしても自然なので、大きさを変えられる
  3: {
    stretch: true,
    colors: { d: OUTLINE, f: '#c8874a', g: '#1d3a5a', G: '#3d6a8a', s: '#f6e8c8', c: '#e8d0a0', C: '#b8986a' },
    rows: [
      'dddddddddddddd',
      'dffffffffffffd',
      ...[
        'cCggsgggCc', 'cCgGggggCc', 'cCGggggGCc', 'cCggggGgCc', 'cCgggggsCc',
        'cCffffffCc',
        'cCgGggggCc', 'cCggggGgCc', 'cCgsggggCc', 'cCGgggggCc', 'cCggggggCc',
      ].map(r => `df${r}fd`),
      'dffffffffffffd',
      'dddddddddddddd',
    ],
  },
  // ラグ: しま模様と房
  4: {
    colors: { d: '#5a2a20', r: '#8a3a30', y: '#d8a23a', w: '#e8d8b0' },
    rows: [
      '.w.w.w.w.w.w.w.w.w.w.w.w.w.w.w.w',
      'dddddddddddddddddddddddddddddddd',
      'drrryyyrrrwwwrrryyyrrrwwwrrryyyd',
      'dddddddddddddddddddddddddddddddd',
      'w.w.w.w.w.w.w.w.w.w.w.w.w.w.w.w.',
    ],
  },
  // スタンドライト: かさ・細い柱・台
  5: {
    colors: { d: OUTLINE, s: '#f6dc9a', S: '#c8984a', c: '#6b3c1a' },
    rows: [
      '..dddd..',
      '.dssssd.',
      '.dssssd.',
      'dssssssd',
      'dSSSSSSd',
      'dddddddd',
      ...Array.from({ length: 16 }, () => '...cd...'),
      '..dccd..',
      '.dccccd.',
      'dddddddd',
    ],
  },
  // 観葉植物: 葉と鉢
  6: {
    colors: { d: OUTLINE, l: '#5f9e4a', L: '#3d6b2e', p: '#b0603a', P: '#7a3e22' },
    rows: [
      '....LL......',
      '...LllL..L..',
      '..LlllL.LlL.',
      '.LlllLLLllL.',
      '.LllLlllllL.',
      'LllLlllLllL.',
      'LlLlllLlllL.',
      '.LLllLlllLL.',
      '..LLlLllLL..',
      '...LLlLL....',
      '....LLL.....',
      '..dddddddd..',
      '..dppppppd..',
      '..dddddddd..',
      '...dppppd...',
      '...dpPPpd...',
      '...dpPPpd...',
      '....dddd....',
    ],
  },
  // ぬいぐるみ: くまのおすわり
  7: {
    colors: { d: OUTLINE, t: '#a8743a', T: '#7a4e22', m: '#e0c08a' },
    rows: [
      '.dd......dd.',
      'dTtd....dtTd',
      'dttddddddttd',
      '.dttttttttd.',
      '.dtdttttdtd.',
      '.dttmmmmttd.',
      '.dttmddmttd.',
      '..dttmmttd..',
      '.dtdttttdtd.',
      'dttdttttdttd',
      'dttdttttdttd',
      '.dd.dddd.dd.',
    ],
  },
}

export function artSize(art: Art) {
  return { cols: art.rows[0].length, rows: art.rows.length }
}

