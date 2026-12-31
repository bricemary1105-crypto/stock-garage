// Dessine de vrais codes-barres (1 = barre noire), pour tester la lecture avec ZXing.
import { createRequire } from 'node:module';
const Z = createRequire(import.meta.url)('@zxing/library');

const L = ['0001101', '0011001', '0010011', '0111101', '0100011', '0110001', '0101111', '0111011', '0110111', '0001011'];
const inverser = (s) => [...s].map((c) => (c === '1' ? '0' : '1')).join('');
const R = L.map(inverser), G = R.map((s) => [...s].reverse().join(''));
const PARITE = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG', 'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL'];
const barres = (largeurs) => largeurs.map((n, i) => (i % 2 ? '0' : '1').repeat(n)).join('');

export const ean13 = (c) => `101${[...c.slice(1, 7)].map((d, i) => (PARITE[c[0]][i] === 'L' ? L : G)[d]).join('')}01010${[...c.slice(7)].map((d) => R[d]).join('')}101`;
export const ean8 = (c) => `101${[...c.slice(0, 4)].map((d) => L[d]).join('')}01010${[...c.slice(4)].map((d) => R[d]).join('')}101`;
export function code128(t) {
  const v = [104, ...[...t].map((c) => c.charCodeAt(0) - 32)];
  v.push(v.reduce((s, x, i) => s + x * Math.max(1, i), 0) % 103, 106);
  return v.map((x) => barres([...Z.Code128Reader.CODE_PATTERNS?.[x] ?? MOTIFS128[x]])).join('');
}
const MOTIFS128 = ('212222 222122 222221 121223 121322 131222 122213 122312 132212 221213 221312 231212 112232 122132 122231 113222 123122 123221 223211 221132 221231 213212 223112 312131 311222 321122 321221 312212 322112 322211 212123 212321 232121 111323 131123 131321 112313 132113 132311 211313 231113 231311 112133 112331 132131 113123 113321 133121 313121 211331 231131 213113 213311 213131 311123 311321 331121 312113 312311 332111 314111 221411 431111 111224 111422 121124 121421 141122 141221 112214 112412 122114 122411 142112 142211 241211 221114 413111 241112 134111 111242 121142 121241 114212 124112 124211 411212 421112 421211 212141 214121 412121 111143 111341 131141 114113 114311 411113 411311 113141 114131 311141 411131 211412 211214 211232 2331112')
  .split(' ').map((m) => [...m].map(Number));
const M39 = { 0: '000110100', 1: '100100001', 2: '001100001', 3: '101100000', 4: '000110001', 5: '100110000', 6: '001110000', 7: '000100101', 8: '100100100', 9: '001100100',
  A: '100001001', B: '001001001', C: '101001000', D: '000011001', '*': '010010100', '-': '010000101' };
export const code39 = (t) => [...`*${t}*`].map((c) => barres([...M39[c]].map((x) => (x === '1' ? 3 : 1)))).join('0');

/** Vidéo Y4M d'une image fixe avec ce code, pour la fausse caméra du navigateur. */
export function video(modules, l = 1280, h = 720, pas = 6) {
  const y = Buffer.alloc(l * h, 235), x0 = Math.floor((l - modules.length * pas) / 2);
  for (let j = 220; j < 500; j++) for (let i = 0; i < modules.length * pas; i++) if (modules[Math.floor(i / pas)] === '1') y[j * l + x0 + i] = 16;
  const image = Buffer.concat([Buffer.from('FRAME\n'), y, Buffer.alloc((l * h) / 2, 128)]);
  return Buffer.concat([Buffer.from(`YUV4MPEG2 W${l} H${h} F10:1 Ip A1:1 C420mpeg2\n`), image, image]);
}
