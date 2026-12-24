import { Buffer } from 'node:buffer';
import { mkdir, readFile } from 'node:fs/promises';
import sharp from 'sharp';

const SUN = '#FFC145';
const INK = '#1F2A44';
const CORAL = '#FF6B5E';
const RES = 'modules/burn-engine/android/src/main/res';
const clear = { r: 0, g: 0, b: 0, alpha: 0 };

const loop = await readFile('assets/source/loop.svg', 'utf8');
const monochrome = await readFile('assets/source/monochrome.svg', 'utf8');

/** Draws an SVG centred on a square, taking up `scale` of its width. */
async function render(svg, output, scale, background = clear, size = 1024) {
  const inner = Math.round(size * scale);
  const art = await sharp(Buffer.from(svg), { density: 400 }).resize(inner, inner).png().toBuffer();
  await sharp({ create: { width: size, height: size, channels: 4, background } })
    .composite([{ input: art }])
    .png()
    .toFile(output);
}

await render(loop, 'assets/icon.png', 0.78, SUN);
// Android crops adaptive icons to about the middle two thirds.
await render(loop, 'assets/android-icon-foreground.png', 0.56);
await render(monochrome, 'assets/android-icon-monochrome.png', 0.56);
await render(loop, 'assets/splash-icon.png', 0.9);

// Notification artwork. Android flips through the numbered frames to animate Loop.
const line = `stroke="${INK}" stroke-width="7" stroke-linecap="round" fill="none"`;
const eyes = {
  happy: `<g ${line}><path d="M58 98 Q72 80 86 98"/><path d="M114 98 Q128 80 142 98"/></g>`,
  closed: `<g ${line}><path d="M58 94 Q72 106 86 94"/><path d="M114 94 Q128 106 142 94"/></g>`,
};
const mouths = {
  chewing: `<path d="M80 134 Q90 126 100 134 T120 134" ${line}/>`,
  asleep: `<circle cx="100" cy="136" r="7" fill="${INK}"/>`,
  sad: `<path d="M82 144 Q100 126 118 144" ${line}/>`,
};
const bit = (x, y, color = CORAL, turn = 0) =>
  `<rect x="${x - 10}" y="${y - 10}" width="20" height="20" rx="5" fill="${color}" stroke="#FFFFFF" stroke-width="3" transform="rotate(${turn} ${x} ${y})"/>`;
const z = (x, y, size) =>
  `<path d="M${x} ${y} h${size} l${-size} ${size} h${size}" stroke="${INK}" stroke-width="6" stroke-linecap="round" stroke-linejoin="round" fill="none"/>`;
const confetti = (shift) =>
  [[22, 30, CORAL], [60, 12, '#FFFFFF'], [148, 16, INK], [180, 44, CORAL], [14, 76, INK], [188, 88, '#FFFFFF']]
    .map(([x, y, color], i) => bit(x, y + shift, color, i * 25 + shift * 3))
    .join('');

const frames = {
  eating_1: { extra: bit(100, 24, CORAL, 10) },
  eating_2: { extra: bit(100, 78, CORAL, 40) },
  eating_3: { extra: bit(100, 128, CORAL, 70) },
  eating_4: { eyes: eyes.happy, mouth: mouths.chewing, squash: 0.95 },
  resting_1: { eyes: eyes.closed, mouth: mouths.asleep, extra: z(146, 44, 14) },
  resting_2: { eyes: eyes.closed, mouth: mouths.asleep, squash: 0.98, extra: z(146, 44, 14) + z(164, 16, 20) },
  full_1: { eyes: eyes.happy, tilt: -6, extra: confetti(0) },
  full_2: { eyes: eyes.happy, tilt: 6, extra: confetti(12) },
  sad: { mouth: mouths.sad },
};

/** Loop in Wi-Fi mode. Matches WIFI in src/components/Mascot.tsx. */
const wifiLoop = loop
  .replace(/<g id="signal"[\s\S]*?<\/g>/, `<g stroke="${INK}" stroke-width="6" stroke-linecap="round" fill="none">
    <circle cx="100" cy="32" r="3" fill="${INK}"/><path d="M86 22 Q100 11 114 22"/><path d="M75 11 Q100 -5 125 11"/></g>`)
  .replaceAll('#3DDC97', '#A9D3F5')
  .replaceAll('#23B07A', '#6FA9DB')
  .replaceAll('#B9F6DA', '#E8F5FF')
  .replaceAll('#FFC145', '#FFB3C1');

/** Puts Loop on a yellow tile, so it shows up on light and dark notifications. */
function pose(source, { eyes: newEyes, mouth: newMouth, squash = 1, tilt = 0, extra = '' }) {
  let art = source.slice(source.indexOf('>') + 1, source.lastIndexOf('</svg>'));
  if (newEyes) art = art.replace(/<g id="eyes">[\s\S]*?<\/g>/, newEyes);
  if (newMouth) art = art.replace(/<g id="mouth">[\s\S]*?<\/g>/, newMouth);
  const move = `translate(100 188) rotate(${tilt}) scale(${2 - squash} ${squash}) translate(-100 -188)`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-20 -16 240 240">
    <rect x="-20" y="-16" width="240" height="240" rx="56" fill="${SUN}"/><g transform="${move}">${art}</g>${extra}</svg>`;
}

await mkdir(`${RES}/drawable-xxhdpi`, { recursive: true });
await mkdir(`${RES}/drawable-xxxhdpi`, { recursive: true });
for (const [name, options] of Object.entries(frames)) {
  await render(pose(loop, options), `${RES}/drawable-xxhdpi/loop_${name}.png`, 1, clear, 288);
  await render(pose(wifiLoop, options), `${RES}/drawable-xxhdpi/wifi_${name}.png`, 1, clear, 288);
}
await render(monochrome, `${RES}/drawable-xxxhdpi/ic_loop.png`, 1, clear, 96);
console.log(`Rendered 4 app images and ${Object.keys(frames).length * 2 + 1} notification images`);
