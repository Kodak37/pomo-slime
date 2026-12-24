

// 部屋のテーマ（選ぶ画面は Wardrobe.tsx）。wall/floor/dot は画面全体の背景、board〜baseTop はスライムの部屋の床と巾木に使う。
// 床（board）は壁よりはっきり明るい色にして、壁と床の境目がひと目で分かるようにしている
const THEMES = [
  { id: 'warm',   label: '暖かい部屋', wall: '#2c1a0e', floor: '#160b03', dot: 'rgba(255,180,80,0.10)', board: '#7a4a24', boardLine: '#5a3416', baseboard: '#1c0e04', baseTop: '#a8652c' },
  { id: 'forest', label: '夜の森',     wall: '#0d1f0d', floor: '#050e05', dot: 'rgba(80,200,80,0.08)',  board: '#4a5a2c', boardLine: '#33401d', baseboard: '#061006', baseTop: '#7a9a46' },
  { id: 'ocean',  label: '海辺',       wall: '#1e4060', floor: '#050a16', dot: 'rgba(80,160,255,0.10)', board: '#c8b080', boardLine: '#9a8458', baseboard: '#050d1a', baseTop: '#c2ab78' },
  { id: 'sakura', label: '桜の部屋',   wall: '#2c1020', floor: '#160608', dot: 'rgba(255,120,160,0.10)', board: '#a89a5a', boardLine: '#5a6a2a', baseboard: '#1a0610', baseTop: '#d08898' },
  { id: 'night',  label: '宇宙',       wall: '#0a0a1f', floor: '#040410', dot: 'rgba(160,80,255,0.10)', board: '#4a4a6a', boardLine: '#2a2a44', baseboard: '#03030c', baseTop: '#8080c8' },
]

export { THEMES }
