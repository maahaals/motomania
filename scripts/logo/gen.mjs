// Gera a logo Motomania em SVG (texto convertido em curvas).
import opentype from "opentype.js";
import fs from "node:fs";

const F = (p) => { const b = fs.readFileSync(`node_modules/@fontsource/${p}`); return opentype.parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); };
const marker = F("permanent-marker/files/permanent-marker-latin-400-normal.woff");
const script = F("yellowtail/files/yellowtail-latin-400-normal.woff");
const amatic = F("amatic-sc/files/amatic-sc-latin-700-normal.woff");

const r = (n) => Math.round(n * 10) / 10;
function textPath(font, txt, x, y, size, anchor = "middle") {
  const w = font.getAdvanceWidth(txt, size);
  const x0 = anchor === "middle" ? x - w / 2 : x;
  return font.getPath(txt, x0, y, size).toPathData(1);
}

// Silhueta da chama: pontos (x,y,ponta?) — pontas ficam afiadas, o resto suavizado
const P = [
  [430, 915, 1], [392, 835], [352, 745], [338, 678], [348, 635], [372, 603],
  [366, 518, 1], [392, 560], [418, 588], [414, 540], [392, 492], [365, 445],
  [352, 362, 1], [384, 398], [418, 428], [424, 382], [413, 336, 1], [440, 360], [458, 340],
  [470, 290], [462, 212, 1], [500, 260], [528, 296], [544, 262], [556, 214],
  [576, 158, 1], [602, 186], [612, 236], [602, 290], [628, 284], [664, 264],
  [716, 262, 1], [694, 296], [676, 322], [706, 322, 1], [682, 360], [652, 398], [636, 446],
  [668, 426], [712, 408, 1], [700, 452], [670, 502], [648, 556],
  [690, 536], [736, 528, 1], [708, 574], [680, 616], [670, 660],
  [702, 646], [722, 626, 1], [718, 690], [700, 728], [724, 750],
  [748, 778, 1], [732, 808], [714, 850], [702, 915, 1],
];

function smooth(points, t = 0.22) {
  const n = points.length;
  const pt = (i) => points[(i + n) % n];
  let d = `M${pt(0)[0]},${pt(0)[1]}`;
  for (let i = 0; i < n; i++) {
    const p0 = pt(i - 1), p1 = pt(i), p2 = pt(i + 1), p3 = pt(i + 2);
    const k1 = p1[2] ? 0 : t, k2 = p2[2] ? 0 : t;
    const c1 = [p1[0] + (p2[0] - p0[0]) * k1, p1[1] + (p2[1] - p0[1]) * k1];
    const c2 = [p2[0] - (p3[0] - p1[0]) * k2, p2[1] - (p3[1] - p1[1]) * k2];
    d += `C${r(c1[0])},${r(c1[1])} ${r(c2[0])},${r(c2[1])} ${p2[0]},${p2[1]}`;
  }
  return d + "Z";
}
const flame = smooth(P);

// "MOTOMANIA" empilhado na vertical, levemente inclinado como no original
const letters = "MOTOMANIA".split("");
let lettersSvg = "";
letters.forEach((ch, i) => {
  const y = 398 + i * 51;
  const x = 545 + i * 2.2;
  lettersSvg += `<path d="${textPath(marker, ch, x, y, 76)}" transform="rotate(8 ${x} ${y - 22})"/>`;
});

const phone = textPath(amatic, "(62)99666-0126", 552, 845, 34);
const desde = textPath(script, "Desde", 222, 566, 96);
const ano = textPath(amatic, "2017", 860, 588, 132);

const svgFull = (bg = true) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="60 60 1000 1000" role="img" aria-label="Motomania - desde 2017">
  <title>Motomania</title>
  <circle cx="560" cy="560" r="490" fill="#1c1c1c"/>
  <circle cx="560" cy="560" r="436" fill="none" stroke="#fff" stroke-width="9"/>
  <path d="${flame}" fill="#9a0000" stroke="#ff6a00" stroke-width="20" stroke-linejoin="round"/>
  <g fill="#ffe81a" stroke="#1c1c1c" stroke-width="5" paint-order="stroke" stroke-linejoin="round">${lettersSvg}</g>
  <path d="${phone}" fill="#ffe81a"/>
  <path d="${desde}" fill="#fff"/>
  <path d="${ano}" fill="#fff"/>
</svg>
`;

// Ícone compacto (só a chama com "M"), para favicon/menu
const iconM = textPath(marker, "M", 545, 650, 230);
const svgIcon = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="300 130 480 820" role="img" aria-label="Motomania">
  <path d="${flame}" fill="#9a0000" stroke="#ff6a00" stroke-width="22" stroke-linejoin="round"/>
  <path d="${iconM}" fill="#ffe81a" stroke="#1c1c1c" stroke-width="10" paint-order="stroke"/>
</svg>
`;
// Favicon quadrado com fundo escuro redondo
const svgFav = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="60 60 1000 1000">
  <circle cx="560" cy="560" r="500" fill="#1c1c1c"/>
  <g transform="translate(560 560) scale(1.05) translate(-540 -540)">
  <path d="${flame}" fill="#9a0000" stroke="#ff6a00" stroke-width="24" stroke-linejoin="round"/>
  <path d="${iconM}" fill="#ffe81a" stroke="#1c1c1c" stroke-width="10" paint-order="stroke"/></g>
</svg>
`;

fs.mkdirSync("out", { recursive: true });
fs.writeFileSync("out/motomania-logo.svg", svgFull());
fs.writeFileSync("out/motomania-icone.svg", svgIcon);
fs.writeFileSync("out/favicon.svg", svgFav);
console.log("ok");
