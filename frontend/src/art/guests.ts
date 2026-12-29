// おきゃくさん（#136）のドット絵（自作）。かめは横向きで、頭が甲らの右に出る形（#161）。1文字が1ドット、'.' は透明。
// その日に合わせて GUEST_MINUTES 分集中すると、その日だけ部屋に来る。並びはサーバーの model/guest.go の Guests と同じ
import type { Art } from './furniture'

/** おきゃくさんが来る、その日の集中の分（25分×3回。サーバーの GuestMinutes と同じ、#265） */
export const GUEST_MINUTES = 75

const D = '#2a1606'

export type Guest = { id: string; name: string; line: string; art: Art }

export const GUESTS: Guest[] = [
  {
    id: 'bird', name: 'ことり', line: 'ちゅん！ がんばってるね',
    art: {
      colors: { d: D, y: '#f6d14a', w: '#d99a2b', k: D, o: '#e8762a' },
      rows: [
        '....dddd....',
        '...dyyyyd...',
        '..dyyyykyd..',
        '..dyyyyyyddd',
        '.dyyyyyyyood',
        '.dyywwwyyddd',
        '.dyywwwyyd..',
        '..dyyyyyd...',
        '...ddddd....',
        '....o..o....',
      ],
    },
  },
  {
    id: 'cat', name: 'ねこ', line: 'にゃーん（ひなたぼっこ中）',
    art: {
      colors: { d: D, g: '#b9a99a', w: '#efe6dc', k: D, p: '#e88a9a' },
      rows: [
        '.d.......d.',
        'dgd.....dgd',
        'dggdddddggd',
        'dgggggggggd',
        'dgkgggggkgd',
        'dggggpggggd',
        '.dgggggggd.',
        '.dgwwwwwgd.',
        '.dgwwwwwgd.',
        '.ddddddddd.',
      ],
    },
  },
  {
    id: 'turtle', name: 'かめ', line: 'のんびり いこうね',
    art: {
      colors: { d: D, h: '#5f9a48', H: '#3f6e30', s: '#a8c878', k: D },
      rows: [
        '....ddddd.......',
        '..ddhhHhhdd..dd.',
        '.dhhHhhhHhhddssd',
        'dhhHhhhhHhhhsksd',
        'dHhhhHHhhhHhsssd',
        'ddddddddddddddd.',
        '.dsd....dsd.....',
        '.ddd....ddd.....',
      ],
    },
  },
  {
    id: 'butterfly', name: 'ちょうちょ', line: 'ひらひら〜',
    art: {
      colors: { d: D, p: '#f29ac0', q: '#fff2a8', k: '#4a2a40' },
      rows: [
        '...d....d...',
        '....d..d....',
        'ddd.dddd.ddd',
        'dppddkkddppd',
        'dpqpdkkdpqpd',
        'dppddkkddppd',
        '.dpdkkkkdpd.',
        '..dddkkddd..',
        '....dddd....',
      ],
    },
  },
  {
    id: 'ghost', name: 'おばけ', line: 'ばあ！ …こわくないよ',
    art: {
      colors: { d: D, w: '#f4f1ff', k: D, p: '#f2a4b8' },
      rows: [
        '...dddddd...',
        '..dwwwwwwd..',
        '.dwwwwwwwwd.',
        '.dwwkwwkwwd.',
        '.dwpwwwwpwd.',
        '.dwwwwwwwwd.',
        '.dwwwwwwwwd.',
        '.dwddwwddwd.',
        '.d..dd..dd..',
      ],
    },
  },
  {
    id: 'snail', name: 'かたつむり', line: 'ゆっくりで いいんだよ',
    art: {
      colors: { d: D, s: '#d9c08a', e: '#c0744a', k: D },
      rows: [
        '.d.d..dddd...',
        '.d.d.deeeed..',
        'dsd.dedddeed.',
        'dsddedeedeed.',
        'dssddeddeed..',
        'dsssdeeeed...',
        'dsssssddddsd.',
        '.dddddddddd..',
      ],
    },
  },
]

export function guestById(id: string | undefined): Guest | undefined {
  return GUESTS.find(g => g.id === id)
}

/** 今日あと何分集中するとおきゃくさんが来るか。もう来ている・まだ1回もしていないときは出さない（undefined） */
export function guestHint(todayMin: number, guest: string | undefined): string | undefined {
  if (guest || todayMin <= 0 || todayMin >= GUEST_MINUTES) return undefined
  return `おきゃくさんまで きょう あと${GUEST_MINUTES - todayMin}分`
}
