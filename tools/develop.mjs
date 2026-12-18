// Rebuild with Node 20+ and sharp 0.34.5: npm install --no-save --no-package-lock sharp@0.34.5
// node tools/develop.mjs   (or pass a local portfolio public/images folder)
// Inputs are the ungraded WebP copies used by adrianosor.io. Only the finished
// SVG is needed by GitHub. All positions are in integer camera pixels.
import sharp from 'sharp'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'
import { writeFile } from 'node:fs/promises'

const W = 400,
  H = 168
const shots = [
  ['landscape', 46, mountain],
  ['photography/gallery/golden-gate', 42, bridge],
  ['photography/sunset', 0, sunset],
]
const ramp = (colors, v) => {
  const palette = colors.split(' ')
  return palette[Math.max(0, Math.min(palette.length - 1, Math.floor(v)))]
}
const bayer = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5]
const dither = (x, y) => (bayer[(y % 4) * 4 + (x % 4)] - 7.5) / 16
// Split the emulsion by subject so a bright rock never gets sky colors.
function mountain(x, y, r, g, b, l, d) {
  if (b > 225 && g > 200 && y < 112) {
    if (r > 218 && b - r < 36) return ramp('addcfc d8eeff fffbea', (r - 219) / 11 + d * 0.45)
    return ramp(
      '3184d1 408fda 4c9fe5 5aacEC 70bdf2 83cbf4 98d9f5 b6e6f4 caeef3 e6f5f0',
      (y + 4) / 12 + d * 0.35 + (r - 185 - y * 0.3) * 0.045,
    )
  }
  if (l > 91 && (r >= g - 5 || b > g + 4))
    return ramp(
      '32486c 4d6687 67789a 8d8eaa b19fa3 d2ab95 f3c692 ffdfa7 fff1ce',
      (l - 94) / 15 + (r - b) / 60 + d * 0.52,
    )
  if (g > b + 15)
    return ramp('0d2031 103336 13433c 1a5945 377448 65904c 93b556 c3cc71', (l - 17) / 13 + d * 0.54)
  return ramp(
    '102139 112b3e 163749 1c4854 225e60 397875 5a9390 82a4a6 91b6ac',
    (l - 24) / 10 + d * 0.58,
  )
}
function bridge(x, y, r, g, b, l, d) {
  if (r > g + 12 && r > 149)
    return ramp(
      '932f50 c93637 ec4332 ff6439 ff8851 ffb270 ffde9c',
      (r - 183) / 16 + d * 0.25 + (g - 145) / 38,
    )
  if (l < 53 || (x > 320 && l < 130 && g >= b))
    return ramp('0c1a30 10273b 193751 235065 356881', l / 21 + d * 0.3)
  if (y < 108 && l > 186 && r <= g + 6) {
    if (
      r > g - 3 &&
      x > 58 &&
      x < 310 &&
      y > 69 &&
      y < 109 &&
      l < 225 &&
      Math.abs(y - Math.min(106, 104 - 0.004 * (x - 170) ** 2)) < 6
    )
      return 'cd95a0'
    return ramp(
      '4e90d2 65a5df 78b7ea 88c4ef a1d4f3 bfe3f2 d1ebed f6eedc ffebc8 ffd2ad',
      y / 11.4 + d * 0.37,
    )
  }
  if (y < 125 || (x > 317 && r > g))
    return ramp('29385e 495e88 637da3 9099bb b6adbb ebbea7 fdd69d', (l - 81) / 24 + d * 0.34)
  return ramp(
    '122846 1f4474 215896 2575b6 268ec6 3aa3d0 62c1dc 8edce8 bcf5f2 ffeaba',
    (l - 60) / 12 + d * 0.54,
  )
}
function sunset(x, y, r, g, b, l, d) {
  if (y < 66 && r > 160) {
    const glow = Math.max(0, (r - 219) * 0.073) + Math.max(0, (g - 160) * 0.055)
    return ramp(
      'ad466c c65063 d95661 e96656 f9764e ff8948 ff9d48 ffb454 ffd16a ffe592 fff0ba fffada fffde8',
      y / 14 + glow + d * 0.53,
    )
  }
  if (x < 215 && r < 148 && g < 80)
    return ramp('1a1732 251936 381f42 4f2848 6d344b 8d414c b65250', (r - 48) / 16 + d * 0.38)
  return ramp(
    '372346 5b3555 85415c a24d61 be5964 dd6560 ef7756 ff9551 ffac4a ffd362 ffe697 fff4cb',
    (l - 58) / 14 + (r - b) / 60 + d * 0.7,
  )
}

// Combine same-color runs into one stroked path per ink. No raster URLs,
// scripts, fonts or requests inside the resulting SVG.
function paths(rows) {
  const inks = new Map()
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length;) {
      const c = row[x],
        start = x++
      while (x < row.length && row[x] === c) x++
      if (c) inks.set(c, (inks.get(c) || '') + 'M' + start + ' ' + y + 'h' + (x - start))
    }
  })
  return (
    '<g fill="none" transform="translate(0 .5)">' +
    [...inks].map(([color, d]) => '<path stroke="#' + color + '" d="' + d + '"/>').join('\n') +
    '</g>'
  )
}
// Cut moving layers from the sampled colors. Fill the few pixels that wind
// can uncover with their neighbors, keeping the ridge and trunks anchored.
function wind(rows, pixels) {
  const clouds = [],
    pines = []
  const layer = () => Array.from({ length: H }, () => [])
  for (const [start, end] of [
    [0, 32],
    [32, 78],
  ]) {
    const sheet = layer()
    for (let y = start; y < end; y++)
      for (let x = 0; x < 130; x++) {
        const red = pixels[(y * W + x) * 3]
        if (red < 197 + y * 0.3) continue
        sheet[y][x] = rows[y][x]
        rows[y][x] = rows[y][160 + (x % 24)]
      }
    // Mirror the cropped left edge so the moving cloud has no hard seam.
    const extended = sheet.map((row) => Array.from({ length: 40 }, (_, x) => row[39 - x]).concat(row))
    clouds.push('<g class="cloud' + start + '">' + put(-40, 0, paths(extended)) + '</g>')
  }
  for (const [cx, top, radius] of [
    [118, 116, 28],
    [321, 92, 41],
  ]) {
    const sheet = layer()
    for (let y = top; y < H; y++) {
      const edge = Math.round(Math.min(radius, (y - top) * 0.84 + 8))
      for (let x = cx - edge; x <= cx + edge; x++) {
        const i = (y * W + x) * 3
        if (pixels[i + 1] - pixels[i + 2] < 15) continue
        sheet[y][x] = rows[y][x]
        rows[y][x] = rows[y][x < cx ? cx - edge - 1 : cx + edge + 1]
      }
    }
    // The wind moves tree tips by two or three pixels, bases by zero.
    pines.push('<g class="pine pine' + cx + '">' + paths(sheet) + '</g>')
  }
  return paths(rows) + clouds.join('') + pines.join('')
}
function sundown(rows) {
  // Keep the glow in the sky but isolate the highlight above the waterline.
  const sunlight = rows.slice(0, 66).map((row, y) =>
    row.map((color, x) => {
      if (x < 254 || !['fff0ba', 'fffada', 'fffde8', 'ffe592'].includes(color)) return null
      rows[y][x] = 'ffd16a'
      return color === 'ffe592' ? 'ffe592' : 'fff0ba'
    }),
  )
  const disc = Array.from({ length: 25 }, (_, y) =>
    Array.from({ length: 25 }, (_, x) => (Math.hypot(x - 12, y - 12) <= 12.25 ? 'fffde8' : null)),
  )
  return (
    paths(rows) +
    '<clipPath id="sky"><rect width="400" height="66"/></clipPath>' +
    '<g clip-path="url(#sky)"><g class="halo">' +
    paths(sunlight) +
    '</g>' +
    '<g class="sun">' +
    put(317, 40, paths(disc)) +
    '</g></g>'
  )
}
async function expose([file, offset, grade]) {
  const path = file + '-mobile.webp'
  let source
  if (process.argv[2]) source = resolve(process.argv[2], path)
  else {
    const photo = await fetch('https://www.adrianosor.io/images/' + path)
    if (!photo.ok) throw new Error(path + ' returned ' + photo.status)
    source = Buffer.from(await photo.arrayBuffer())
  }
  const pixels = await sharp(source)
    .resize(W)
    .extract({ left: 0, top: offset, width: W, height: H })
    .removeAlpha()
    .raw()
    .toBuffer()
  const rows = Array.from({ length: H }, (_, y) =>
    Array.from({ length: W }, (_, x) => {
      const i = (y * W + x) * 3,
        r = pixels[i],
        g = pixels[i + 1],
        b = pixels[i + 2]
      return grade(x, y, r, g, b, 0.28 * r + 0.55 * g + 0.17 * b, dither(x, y))
    }),
  )
  if (grade === mountain) return wind(rows, pixels)
  if (grade === sunset) return sundown(rows)
  return paths(rows)
}

// A small bitmap alphabet for the wordmark. The ink border, bevel and
// offset extrusion are pixel offsets, so no installed fonts are needed.
const alphabet = {
  a: '0000000/0000000/0111110/0111111/0000011/0111111/1110011/1100011/1111111/0111101',
  d: '0000011/0000011/0000011/0111011/1111111/1100011/1100011/1100011/1111111/0111011',
  r: '000000/000000/000000/110111/111111/111000/110000/110000/110000/110000',
  i: '11/11/00/11/11/11/11/11/11/11',
  n: '0000000/0000000/0000000/1101110/1111111/1110011/1100011/1100011/1100011/1100011',
  o: '0000000/0000000/0000000/0111110/1111111/1100011/1100011/1100011/1111111/0111110',
  s: '0000000/0000000/0000000/0111111/1111111/1100000/0111110/0000011/1111111/1111110',
}
const ink = '141e38',
  cream = 'fff8db'
function put(x, y, body) {
  return '<g transform="translate(' + x + ' ' + y + ')">' + body + '</g>'
}
function wordmark() {
  let x = 0,
    body = ''
  const defs = []
  for (const [index, char] of [...'adrian osorio'].entries()) {
    if (char === ' ') {
      x += 11
      continue
    }
    const grid = alphabet[char].split('/')
    const fill = Array.from({ length: 40 }, () => [])
    const paint = (dx, dy, color) => {
      grid.forEach((line, y) =>
        [...line].forEach((v, u) => {
          if (v === '1')
            for (let k = 0; k < 3; k++)
              for (let j = 0; j < 3; j++) fill[y * 3 + k + 2 + dy][u * 3 + j + 2 + dx] = color
        }),
      )
    }
    for (let j = -2; j <= 5; j++) for (let k = -2; k <= 2; k++) paint(k, j, ink)
    paint(0, 3, '784658')
    paint(0, 2, 'd67b58')
    paint(0, 1, 'ffbc77')
    paint(0, 0, cream)
    if (!defs.includes(char)) {
      body += '<defs><g id="letter-' + char + '">' + paths(fill) + '</g></defs>'
      defs.push(char)
    }
    body += put(
      x,
      0,
      '<g class="letter" style="animation-delay:' +
        index * 0.085 +
        's"><use href="#letter-' +
        char +
        '"/></g>',
    )
    x += grid[0].length * 3 + 4
  }
  return put(Math.round((W - x) / 2), 22, body)
}
// The face and the camera have separate poses so the hands travel with
// the camera, the eyes blink and the lens catches the light at the shutter.
function photographer() {
  const colors = { X: ink, w: cream, g: 'b4c7df', p: 'ff8f83', b: '457698', h: '75dafa', r: 'fb6149' }
  const draw = (sprite) => paths(sprite.map((row) => [...row].map((c) => colors[c])))
  const body = draw([
    '........XXXXXXXX.......',
    '......XXwwwwwwwwXX.....',
    '.....XwwwwwwwwwwwwX....',
    '....XwwwwwwwwwwwwwwX...',
    '...XwwwwwwwwwwwwwwwwX..',
    '...XwwwwwwwwwwwwwwwwX..',
    '..XwwwwwwwwwwwwwwwwwgX.',
    '..XwwwwwwwwwwwwwwwwwgX.',
    '..XwwwwwwwwwwwwwwwwwgX.',
    '..XwwppwwwwwwwwwppwwgX.',
    '..XwwppwwwXXXwwwppwwgX.',
    '..XwXwwwwwwwwwwwwwwXgX.',
    '..XwwXwwwwwwwwwwwwXwgX.',
    '..XwwwXwwwwwwwwwwXwwgX.',
    '..XwwwwXwwwwwwwwXwwwgX.',
    '..XwwwwwXwwwwwwXwwwwgX.',
    '..XwwwwwwXwwwwXwwwwwgX.',
    '..XwwwwwwwXXXXwwwwwwgX.',
    '..XwwwwwwwwwwwwwwwwwgX.',
    '..XwwwwwwwwwwwwwwwwwgX.',
    '..XwwwwwwwwwwwwwwwwwgX.',
    '.XwwwwwwwwwwwwwwwwwwgX..',
    '.XwwwwggwwwggwwwggwwwgX',
    '.XwgggXXgggXXgggXXggggX',
    '..XXXX..XXX..XXX..XXXX.',
  ])
  const eyes = put(
    5,
    6,
    '<g class="eyes">' + draw(['..X.......X..', '.X.X.....X.X.', 'X...X...X...X']) + '</g>',
  )
  const camera = draw([
    '.........XXXXX.........',
    '......XXXXgggXXXXX.....',
    '..XXXXrrgggggggggXXXX..',
    '.XwXgggggXXXXXggwgXwwX.',
    '.XwwXbbbXbbbhbXbbXwwwgX',
    '.XwwgXbbXbhXXbXbXwwwggX',
    '..XggXbbXbXXXbXbXggggX.',
    '...XXXXXXbbbbbXXXXXXX..',
    '.........XXXXX.........',
  ])
  const hands = put(
    0,
    12,
    '<g class="camera">' + camera + put(12, 5, '<g class="snap"><use href="#glint"/></g>') + '</g>',
  )
  return put(343, 105, '<g class="float"><g transform="scale(2)">' + body + eyes + hands + '</g></g>')
}
function twinkle(x, y, phase, size = 1) {
  return put(
    x,
    y,
    '<g transform="scale(' +
      size +
      ')"><g class="spark" style="animation-delay:-' +
      phase +
      's"><use href="#glint"/></g></g>',
  )
}
function scenery(i) {
  let s = ''
  // Separate wing poses, then move the flock across the skyline.
  const birds = [
    [0, 2],
    [12, -3],
    [22, 0],
  ]
    .map(([x, y], n) =>
      put(
        x,
        y,
        '<path class="flap" style="animation-delay:-' +
          n * 0.27 +
          's" fill="#223350" d="M0 0h2v1h1v1h1v-1h1v-1h2v1H6v1H5v1H2V2H1V1H0Z"/>',
      ),
    )
    .join('')
  s += put(0, [67, 63, 59][i], '<g class="flock">' + birds + '</g>')
  if (!i) {
    for (const [x, y, t] of [
      [46, 128, 2],
      [85, 144, 1],
      [119, 121, 0],
      [204, 152, 1.6],
      [270, 143, 0.2],
      [317, 121, 2.2],
      [31, 104, 1.3],
    ])
      s += put(
        x,
        y,
        '<path class="fly" style="animation-delay:-' + t + 's" fill="#fff586" d="M0 0h2v2H0Z"/>',
      )
  } else {
    for (let n = 0; n < 44; n++) {
      const x = i === 1 ? 10 + ((n * 53) % 282) : 211 + ((n * 53) % 186)
      const y = i === 1 ? 130 + ((n * 17) % 36) : 71 + ((n * 17) % 91)
      const w = 2 + ((n * 7) % 9)
      s += put(
        x,
        y,
        '<path class="water" style="animation-delay:-' +
          (n % 19) * 0.11 +
          's" fill="#' +
          (i === 1 ? 'abebff' : 'fff3a9') +
          '" d="M0 0h' +
          w +
          'v1H0Z"/>',
      )
    }
    for (const [n, [x, y]] of (i === 1
      ? [
          [94, 148],
          [145, 134],
          [252, 155],
          [46, 139],
        ]
      : [
          [303, 86],
          [347, 100],
          [319, 135],
          [265, 116],
        ]
    ).entries())
      s += twinkle(x, y, n * 0.64, 0.75)
  }
  return s
}

const frames = await Promise.all(shots.map(expose))
const strip = frames
  .map((scene, i) => put(0, H * i, '<g id="photo' + i + '">' + scene + scenery(i) + '</g>'))
  .join('\n')
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="504" viewBox="0 0 400 168" shape-rendering="crispEdges" overflow="hidden" role="img" aria-labelledby="title desc">
<title id="title">Adrian Osorio</title>
<desc id="desc">Three of my photos in pixels. A forested ridge, the Golden Gate Bridge and the sun sinking into the Pacific.</desc>
<style>
  .snap,.fly,.water { opacity:0 }
  @media (prefers-reduced-motion: no-preference) {
    .roll { animation: advance 15s cubic-bezier(.76,0,.24,1) infinite }
    .name { animation: rise 15s ease-in-out infinite }
    .letter { animation: hop 5s steps(4) infinite }
    .float { animation: hover 2.5s steps(5) infinite }
    .cloud0 { animation: breeze 15s steps(44) infinite }
    .cloud32 { animation: haze 15s steps(26) infinite }
    .pine { transform-origin: 0 168px; animation: sway 3s steps(4) infinite }
    .pine118 { animation-delay:-.48s }
    .halo { animation: pulse 2.5s steps(8) infinite }
    .sun { animation: set 15s steps(14) infinite }
    .eyes { transform-origin: 0 3px; animation: blink 5s steps(2) infinite }
    .camera { animation: lift 5s steps(8) infinite }
    .snap { animation: shutter 5s steps(3) infinite }
    .flock { animation: pass 10s linear infinite }
    .flap { animation: beat .8s steps(1) infinite }
    .spark { animation: star 2.5s steps(4) infinite }
    .fly { animation: drift 2.5s steps(7) infinite }
    .water { animation: ripple 2s steps(6) infinite }
  }
  @keyframes breeze {0%,100%{transform:translateX(-6px)} 50%{transform:translateX(38px)}}
  @keyframes haze {0%,100%{transform:translateX(0)} 50%{transform:translateX(26px)}}
  @keyframes sway {0%,100%{transform:skewX(1deg)} 40%{transform:skewX(-2deg)} 70%{transform:skewX(.3deg)}}
  @keyframes set {0%,63.33%{transform:translateY(-5px)} 97%,100%{transform:translateY(9px)}}
  @keyframes pulse {0%,100%{opacity:.48} 50%{opacity:1}}
  @keyframes blink {0%,36%,40%,100%{transform:scaleY(1)} 38%{transform:scaleY(.25)}}
  @keyframes lift {0%,65%,96%,100%{transform:translateY(0)} 75%,89%{transform:translateY(-8px)}}
  @keyframes advance {
    0%,30% {transform:translateY(0)}
    33.33333%,63.33333% {transform:translateY(-168px)}
    66.66667%,96.66667% {transform:translateY(-336px)}
    100% {transform:translateY(-504px)}
  }
  @keyframes rise {0%,63.33%,100%{transform:translateY(0)} 66.67%,96.67%{transform:translate(-36px,-5px)}}
  @keyframes hop {0%,10%,100%{transform:translateY(0)} 5%{transform:translateY(-4px)}}
  @keyframes hover {0%,100%{transform:translateY(0)} 50%{transform:translateY(-5px)}}
  @keyframes shutter {0%,81%,89%,100%{opacity:0;transform:scale(.1)} 84%{opacity:1;transform:scale(1.4)}}
  @keyframes pass {from{transform:translateX(-34px)} to{transform:translateX(404px)}}
  @keyframes beat {0%,100%{transform:scaleY(1)} 50%{transform:translateY(4px) scaleY(-1)}}
  @keyframes star {0%,50%,100%{transform:scale(0)} 75%{transform:scale(1)}}
  @keyframes drift {0%{opacity:0} 45%{opacity:1} 100%{opacity:0;transform:translate(3px,-9px)}}
  @keyframes ripple {0%,40%{opacity:0} 65%{opacity:.92} 100%{opacity:0;transform:translateX(6px)}}
</style>
<defs><path id="glint" fill="#fffad6" d="M-1-5h2v3h1v1h3v2H2v1H1v3h-2V2h-1V1h-3v-2h3v-1h1Z"/></defs>
<g class="roll">
${strip}
<use href="#photo0" y="504"/>
</g>
<g class="name">${wordmark()}${twinkle(49, 41, 0.7)}${twinkle(57, 32, 0.36, 0.55)}${twinkle(351, 31, 1.86)}${twinkle(357, 40, 1.57, 0.55)}</g>
${photographer()}
</svg>\n`
await writeFile(new URL('../assets/roll.svg', import.meta.url), svg)
// The HTML picture source also handles browsers that ignore the OS motion
// preference inside an image subdocument.
const still =
  svg.slice(0, svg.indexOf('<style>')) +
  '<style>.snap{display:none}</style>' +
  svg.slice(svg.indexOf('<defs>'), svg.indexOf('<g class="roll">')) +
  frames[0] +
  wordmark() +
  photographer() +
  '</svg>'
await sharp(Buffer.from(still))
  .png({ palette: true })
  .toFile(fileURLToPath(new URL('../assets/still.png', import.meta.url)))
