// アイテムのドット絵（自作）: ごはん・帽子・ミニゲームの物（#53）。描き方は家具と同じ（1文字＝1ドット、'.' は透明）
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
  // ミニゲームで落ちてくる物
  apple: { colors: { r: '#d0443a', R: '#f08a7a', l: '#5f9e4a', s: '#6b3c1a' }, rows: [
    '....s.ll..', '....s.l...', '.rrrrrrrr.', 'rrRrrrrrrr', 'rrrrrrrrrr', 'rrrrrrrrrr', 'rrrrrrrrrr', '.rrrrrrrr.', '..rrrrrr..', '...r..r...',
  ] },
  berry: { colors: { b: '#4a5ab0', B: '#8a9ae0', l: '#5f9e4a' }, rows: [
    '...ll...', '..bbbb..', '.bbBBbb.', 'bbbbbbbb', 'bbbbbbbb', 'bbbbbbbb', '.bbbbbb.', '..bbbb..',
  ] },
  corn: { colors: { y: '#f2c84a', Y: '#c8983a', g: '#5f9e4a' }, rows: [
    '...yy...', '..yYyy..', '..yyYy..', '..yYyy..', '..yyYy..', '..yYyy..', '..yyYy..', 'g.yYyy.g', 'gg.yy.gg', '.gg..gg.', '..gggg..', '...gg...',
  ] },
  strawberry: { colors: { r: '#d8384a', s: '#f6e0a0', g: '#5f9e4a' }, rows: [
    '...gggg...', '..gggggg..', '.rrrrrrrr.', 'rrsrrrsrrr', 'rrrrrrrrrr', 'rrrsrrrsrr', '.rrrrrrrr.', '..rrsrrr..', '...rrrr...', '....rr....',
  ] },
  carrot: { colors: { o: '#f08a3a', O: '#c8602a', g: '#5f9e4a' }, rows: [
    '...g.g....', '....gg....', '...oooo...', '...oOoo...', '...oooo...', '....oOo...', '....ooo...', '....oo....', '....oo....', '.....o....',
  ] },
  bread: { colors: { b: '#a8652c', c: '#f0d0a0' }, rows: [
    '..bbbbbbbb..', '.bbccccccbb.', 'bbccccccccbb', 'bccccccccccb', 'bccccccccccb', 'bccccccccccb', 'bbbbbbbbbbbb',
  ] },
  cactus: { colors: { g: '#5f9e4a', G: '#3d6b2e' }, rows: [
    '...gg...', '...gG...', 'g..gG...', 'g..gG..g', 'gg.gG..g', '.gggG.gg', '...gGgg.', '...gG...', '...gG...', '...gG...',
  ] },
  hole: { colors: { b: '#6b4426', d: '#120a04' }, rows: [
    '..bbbbbb..', '.bddddddb.', 'bddddddddb', 'bddddddddb', '.bddddddb.', '..bbbbbb..',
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
