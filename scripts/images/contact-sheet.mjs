// 변환본 78장을 id와 함께 늘어놓은 대조표를 만든다. 그림이 id와 맞는지, 흰 모서리가 보이는지 눈으로 확인하는 용도다.
// 사용법: node scripts/images/contact-sheet.mjs [--out test-results/cards]
//   all.png에 78장, major.png와 슈트별 png에 큰 그림. 화면과 같은 모서리 곡률을 어두운 바탕에 적용한다.
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import sharp from 'sharp';
import { CARDS, OUTPUT, outputPath, ROOT } from './rules.mjs';

const { values } = parseArgs({ options: { out: { type: 'string', default: 'test-results/cards' } } });
const out = path.resolve(values.out);

const GROUND = '#211C1A';
const GAP = 16;

const svg = (width, height, body) =>
  Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">${body}</svg>`);

async function tile({ id, nameEn }, width) {
  const height = Math.round((width * OUTPUT.height) / OUTPUT.width);
  // border-radius: 6.5% / 3.8%
  const corners = `<rect width="${width}" height="${height}" rx="${width * 0.065}" ry="${height * 0.038}"/>`;
  const picture = await sharp(path.join(ROOT, outputPath(id)))
    .resize(width, height)
    .ensureAlpha()
    .composite([{ input: svg(width, height, corners), blend: 'dest-in' }])
    .png()
    .toBuffer();
  const line = (y, size, text) =>
    `<text x="50%" y="${y}" font-size="${size}" text-anchor="middle">${text}</text>`;
  const label = svg(
    width,
    52,
    `<g fill="#F3EBD8" font-family="sans-serif">${line(22, 20, id)}${line(43, 15, nameEn)}</g>`,
  );
  return { picture, label, height };
}

async function sheet(name, cards, columns, width) {
  const tiles = await Promise.all(cards.map((card) => tile(card, width)));
  const rowHeight = tiles[0].height + 52 + GAP;
  const layers = tiles.flatMap(({ picture, label, height }, index) => {
    const left = GAP + (index % columns) * (width + GAP);
    const top = GAP + Math.floor(index / columns) * rowHeight;
    return [
      { input: picture, left, top },
      { input: label, left, top: top + height },
    ];
  });
  const file = path.join(out, `${name}.png`);
  await sharp({
    create: {
      width: GAP + columns * (width + GAP),
      height: GAP + Math.ceil(cards.length / columns) * rowHeight,
      channels: 3,
      background: GROUND,
    },
  })
    .composite(layers)
    .png()
    .toFile(file);
  console.log(file);
}

mkdirSync(out, { recursive: true });
await sheet('all', CARDS, 13, 170);
for (const [group, cards] of Map.groupBy(CARDS, ({ suit, arcana }) => suit ?? arcana)) {
  await sheet(group, cards, group === 'major' ? 8 : 7, 260);
}
