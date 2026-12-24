// 部屋のテーマごとの「中身」（#49）。色を変えるだけでなく、壁・床の柄、窓の外の景色、壁の小物を変えて、
// 名前を見なくても「森」「海辺」と分かるようにする。絵は家具と同じ描き方（1文字＝1ドット、'.' は透明）
import type { Art } from './furniture'

export type FloorKind = 'planks' | 'sand' | 'tatami' | 'grid'

export type ThemeScene = {
  /** 壁の柄（CSS background-image）。地の色は THEMES の wall */
  wallPattern: string
  wallPatternSize?: string
  floor: FloorKind
  /** 窓の外の景色（20×12）と、窓枠の色 */
  view: { rows: string[]; colors: Record<string, string>; frame: string }
  /** 壁の小物と、その位置（部屋の幅・高さに対する%） */
  decor: Art & { x: number; y: number }
}

const D = '#1a0d04' // 窓枠や小物のふち

/** 景色（20×12）を窓枠で囲んで 24×16 の絵にする */
export function windowArt(view: ThemeScene['view']): Art {
  const W = 22
  return {
    colors: { ...view.colors, d: D, f: view.frame },
    rows: [
      'd'.repeat(W + 2),
      'd' + 'f'.repeat(W) + 'd',
      ...view.rows.map(r => `df${r}fd`),
      'd' + 'f'.repeat(W) + 'd',
      'd'.repeat(W + 2),
    ],
  }
}

export const THEME_SCENES: Record<string, ThemeScene> = {
  // 暖かい部屋: 縦じまの壁紙、板張りの床、夕暮れの町、かけ時計
  warm: {
    wallPattern: 'repeating-linear-gradient(to right, rgba(255,255,255,0.035) 0 3px, transparent 3px 28px)',
    floor: 'planks',
    view: {
      frame: '#a8652c',
      colors: { p: '#c86a6a', o: '#e89a4a', y: '#f6dc7a', b: '#3a2030', l: '#f6c85a' },
      rows: [
        'pppppppppppppppppppp',
        'pppppppppppppyyppppp',
        'ooooooooooooyyyyoooo',
        'oooooooooooooyyooooo',
        'oooooooooooooooooooo',
        'ooobbbooooooobbboooo',
        'oobbbbbooobbbbbbbooo',
        'bbblbbbbobbblbbblbbb',
        'bbbbbblbbbbbbbbbbbbb',
        'bblbbbbbbbblbbbblbbb',
        'bbbbbbbbbbbbbbbbbbbb',
        'bbbbblbbbbbbblbbbbbb',
      ],
    },
    decor: {
      x: 30, y: 12,
      colors: { d: D, w: '#f6e8c8', h: '#3a2210' },
      rows: [
        '..dddddd..',
        '.dwwwwwwd.',
        'dwwwwhwwwd',
        'dwwwwhwwwd',
        'dwwwwhwwwd',
        'dwwwwhhhwd',
        'dwwwwwwwwd',
        'dwwwwwwwwd',
        '.dwwwwwwd.',
        '..dddddd..',
      ],
    },
  },
  // 夜の森: 丸太の壁、森の夜と月、つりさげランタン
  forest: {
    wallPattern: 'repeating-linear-gradient(to bottom, rgba(255,255,255,0.06) 0 3px, transparent 3px 22px, rgba(0,0,0,0.3) 22px 26px)',
    floor: 'planks',
    view: {
      frame: '#5a4a2a',
      colors: { n: '#14203a', s: '#f6e8c8', m: '#f6e8a0', T: '#3d6b2e', t: '#1f3a1a' },
      rows: [
        'nnnnnnnnnnnnnnnnnnnn',
        'nnsnnnnnnnnnnnmmnnnn',
        'nnnnnnnnnnnnnmmmmnnn',
        'nnnnnnsnnnnnnmmmmnnn',
        'nnnTnnnnnnnnnnmmnnsn',
        'nnTTTnnnnnTnnnnnnnnn',
        'nTTTTTnnnTTTnnnnTnnn',
        'TTtTTTTnTTTTTnnTTTnn',
        'TttTtTTTTtTTTTTTtTTn',
        'ttttttTtttttTTtttTTT',
        'tttttttttttttttttttt',
        'tttttttttttttttttttt',
      ],
    },
    decor: {
      x: 30, y: 6,
      colors: { c: '#6b4a2a', d: D, y: '#f6c85a', Y: '#fff2b0' },
      rows: [
        '...cc...',
        '...cc...',
        '...cc...',
        '..dddd..',
        '.dyyyyd.',
        '.dyyyyd.',
        '.dyYYyd.',
        '.dyYYyd.',
        '.dyyyyd.',
        '.dyyyyd.',
        '..dddd..',
        '...dd...',
      ],
    },
  },
  // 海辺: 板張りの壁、砂の床、海と太陽、うき輪
  ocean: {
    wallPattern: 'repeating-linear-gradient(to right, rgba(255,255,255,0.07) 0 44px, rgba(0,0,0,0.25) 44px 47px)',
    floor: 'sand',
    view: {
      frame: '#e8e0d0',
      colors: { k: '#6ab0e0', w: '#ffffff', y: '#f6dc7a', s: '#2a6aa8', S: '#8ad0f0', a: '#e8d0a0' },
      rows: [
        'kkkkkkkkkkkkkkkkkkkk',
        'kkkwwwkkkkkkkkkyykkk',
        'kkwwwwwkkkkkkkyyyykk',
        'kkkkkkkkkkkkkkyyyykk',
        'kkkkkkkkkkkkkkkyykkk',
        'kkkkkkkkkkkkkkkkkkkk',
        'ssssssssssssssssssss',
        'sSsssssSSsssssssSSss',
        'ssssSSssssssSSssssss',
        'SsssssssSSsssssssSss',
        'aaaaaaaaaaaaaaaaaaaa',
        'aaaaaaaaaaaaaaaaaaaa',
      ],
    },
    decor: {
      x: 30, y: 14,
      colors: { r: '#d85a4a', w: '#f6f0e0' },
      rows: [
        '..rrwwrr..',
        '.rr....rr.',
        'rr......rr',
        'w........w',
        'w........w',
        'rr......rr',
        '.rr....rr.',
        '..rrwwrr..',
      ],
    },
  },
  // 桜の部屋: 障子の壁、たたみの床、桜の木、かけじく
  sakura: {
    wallPattern: [
      'repeating-linear-gradient(to right, rgba(255,230,240,0.10) 0 3px, transparent 3px 44px)',
      'repeating-linear-gradient(to bottom, rgba(255,230,240,0.10) 0 3px, transparent 3px 44px)',
    ].join(', '),
    floor: 'tatami',
    view: {
      frame: '#6b3c2a',
      colors: { v: '#8a7ab8', P: '#f0a0c0', p: '#fbd0e0', r: '#5a3020', g: '#4f7a3a' },
      rows: [
        'vvvvvvvvvvvvvvvvvvvv',
        'vvvvvPPPvvvvvvvvvvpv',
        'vvvPPpPPPPvvvvvvvvvv',
        'vvPPPPpPPPPPvvpvvvvv',
        'vPPpPPPPPpPPPvvvvvvv',
        'vPPPPPPPPPPPPPvvvvpv',
        'vvPPPpPPPPPPPvvvvvvv',
        'vvvvvPrrPPvvvvvpvvvv',
        'vvvvvvrrvvvvvvvvvvvv',
        'vvvvvvrrvvvvpvvvvvvv',
        'ggggggrrgggggggggggg',
        'gggggggggggggggggggg',
      ],
    },
    decor: {
      x: 30, y: 8,
      colors: { c: '#6b4a2a', s: '#4a2a1a', p: '#f6ecd8', P: '#e07898' },
      rows: [
        '...cc...',
        '..c..c..',
        'ssssssss',
        '.pppppp.',
        '.pppppp.',
        '.ppPPpp.',
        '.pPPPPp.',
        '.ppPPpp.',
        '.pppppp.',
        '.pppppp.',
        '.pppppp.',
        '.pppppp.',
        'ssssssss',
      ],
    },
  },
  // 宇宙: 金属パネルの壁、格子の床、星と惑星、計器パネル
  night: {
    wallPattern: [
      'repeating-linear-gradient(to right, rgba(255,255,255,0.06) 0 2px, transparent 2px 88px)',
      'repeating-linear-gradient(to bottom, rgba(255,255,255,0.06) 0 2px, transparent 2px 64px)',
      'radial-gradient(circle at 8px 8px, rgba(255,255,255,0.18) 2px, transparent 3px)',
    ].join(', '),
    wallPatternSize: 'auto, auto, 88px 64px',
    floor: 'grid',
    view: {
      frame: '#7a7aa0',
      colors: { n: '#06061a', s: '#c8c8f0', S: '#ffffff', p: '#d88a5a', P: '#a05a3a', r: '#e8d0a0' },
      rows: [
        'nnnnnnnnnnnnnnnnnnnn',
        'nnsnnnnnnnnnnnsnnnnn',
        'nnnnnnnnSnnnnnnnnnnn',
        'nnnnnnnnnnnnpppnnnnn',
        'nnnsnnnnnnnpppppnnnn',
        'nnnnnnnnnrrrrrrrrrnn',
        'nnnnnnnnnnnpppPPnnnn',
        'nnnnnSnnnnnnpPPnnnnn',
        'nnnnnnnnnnnnnnnnnnsn',
        'nsnnnnnnnnsnnnnnnnnn',
        'nnnnnnnnnnnnnnnnnnnn',
        'nnnnnnsnnnnnnnnSnnnn',
      ],
    },
    decor: {
      x: 28, y: 16,
      colors: { d: D, m: '#5a5a7a', b: '#3a8ac8', g: '#5ec8d8', r: '#e8604c' },
      rows: [
        'dddddddddddd',
        'dmmmmmmmmmmd',
        'dmbbbbbmgmrd',
        'dmbbbbbmmmmd',
        'dmbbbbbmrmgd',
        'dmmmmmmmmmmd',
        'dddddddddddd',
      ],
    },
  },
}

/** 床の柄（CSS）。どれも巾木の下に影を入れる */
export function floorBackground(kind: FloorKind, line: string): { image: string; size: string } {
  const shadow = 'linear-gradient(to bottom, rgba(0,0,0,0.35), transparent 18px)'
  switch (kind) {
    case 'sand':
      return {
        image: [shadow, `radial-gradient(circle, ${line} 1px, transparent 1.5px)`, `radial-gradient(circle, rgba(255,255,255,0.25) 1px, transparent 1.5px)`].join(', '),
        size: 'auto, 11px 9px, 17px 13px',
      }
    case 'tatami':
      return {
        image: [shadow, `repeating-linear-gradient(to right, transparent 0 118px, ${line} 118px 124px)`, `repeating-linear-gradient(to bottom, rgba(0,0,0,0.08) 0 2px, transparent 2px 6px)`].join(', '),
        size: 'auto, auto, auto',
      }
    case 'grid':
      return {
        image: [shadow, `repeating-linear-gradient(to right, transparent 0 30px, ${line} 30px 32px)`, `repeating-linear-gradient(to bottom, transparent 0 14px, ${line} 14px 16px)`].join(', '),
        size: 'auto, auto, auto',
      }
    default:
      return {
        image: [shadow, `repeating-linear-gradient(to bottom, transparent 0 16px, ${line} 16px 18px)`, `repeating-linear-gradient(to right, transparent 0 94px, ${line} 94px 96px)`].join(', '),
        size: 'auto, auto, 192px 36px',
      }
  }
}
