// Approximate KVV line colours (network map). Unknown lines get a stable
// colour derived from their name so they are still easy to tell apart.
const KVV_COLORS = {
  1: '#ED1C24', 2: '#0071BC', 3: '#947139', 4: '#FFCB04', 5: '#00C0F3',
  8: '#F7931D',
  S1: '#00A76D', S11: '#00A76D', S12: '#00A76D',
  S2: '#A066AA',
  S3: '#00A99D', S31: '#00A99D', S32: '#00A99D', S33: '#8D5CA6',
  S4: '#9F184C', S41: '#9F184C', S42: '#9F184C',
  S5: '#F69795', S51: '#F69795', S52: '#F69795',
  S6: '#282268', S7: '#FFF200', S71: '#FFF200', S8: '#6E692A', S81: '#6E692A',
  S9: '#A3CEB0',
};

function hashHue(text) {
  let h = 0;
  for (const ch of text) h = (h * 31 + ch.codePointAt(0)) % 360;
  return h;
}

function textOn(hex) {
  const n = parseInt(hex.slice(1), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255]
    .map((c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return lum > 0.4 ? '#17202B' : '#FFFFFF';
}

/** Inline style + shape class for a line badge. */
export function lineBadge(line, product) {
  const color = KVV_COLORS[line];
  const shape = product === 'sbahn' ? 'pill'
    : product === 'bus' ? 'bus'
    : product === 'train' ? 'train' : 'tram';
  if (product === 'bus' || product === 'train') {
    return { shape, style: '' };
  }
  const bg = color ?? `hsl(${hashHue(line)} 55% 42%)`;
  const fg = color ? textOn(color) : '#FFFFFF';
  return { shape, style: `--badge-bg:${bg};--badge-fg:${fg}` };
}
