// アイテムのドット絵（自作）: ごはん・帽子（#53）。描き方は家具と同じ（1文字＝1ドット、'.' は透明）
import type { Art } from './furniture'

const D = '#2a1606'

export const ITEM_ART = {
  // ごはん
  mushroom: { colors: { d: D, r: '#c8433a', w: '#f6e8c8', s: '#e8d0a0' }, rows: [
    '...dddd...', '..drrrrd..', '.drwrrwrd.', 'drrrrrrrrd', 'drwrrrrwrd', 'dddddddddd', '...dssd...', '...dssd...', '...dssd...', '...dddd...',
  ] },
  onigiri: { colors: { d: D, w: '#f6f0e0', n: '#1f3a2a' }, rows: [
    '....dd....', '...dwwd...', '..dwwwwd..', '..dwwwwd..', '.dwwwwwwd.', '.dwwwwwwd.', 'dwwnnnnwwd', 'dwwnnnnwwd', 'dwwnnnnwwd', 'dddddddddd',
  ] },
  steak: { colors: { d: D, m: '#a8432a', f: '#f0c8a0' }, rows: [
    '..dddddddd..', '.dmmmmmmmmd.', 'dmmfmmmmmmmd', 'dmmmmmffmmmd', 'dmmmmmmmmmmd', '.dmmmmmmmmd.', '..dddddddd..',
  ] },
  // 帽子
  crown: { colors: { y: '#f2c84a', Y: '#c8983a', r: '#d8384a' }, rows: [
    'y....yy....y', 'yy..yyyy..yy', 'yyy.yyyy.yyy', 'yyyyyyyyyyyy', 'yyryyyyyyryy', 'yyyyyryyyyyy', 'YYYYYYYYYYYY',
  ] },
  santa: { colors: { r: '#d0443a', w: '#f6f0e0' }, rows: [
    '..........ww', '.........www', '......rrrrw.', '.....rrrrr..', '....rrrrrr..', '...rrrrrrr..', '..rrrrrrrrr.', 'wwwwwwwwwwww', 'wwwwwwwwwwww',
  ] },
  helmet: { colors: { w: '#f6f0e0', W: '#b8b0a0', r: '#d0443a' }, rows: [
    '....wwww....', '..wwwwwwww..', '.wwwwrrwwww.', '.wwwrrrrwww.', 'wwwwwrrwwwww', 'wwwwwwwwwwww', 'WWWWWWWWWWWW',
  ] },
} satisfies Record<string, Art>

export type ItemName = keyof typeof ITEM_ART
