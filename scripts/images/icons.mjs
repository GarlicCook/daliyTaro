// assets/app-icon.svg로 public/icons/의 앱 아이콘을 만든다. 네트워크를 쓰지 않는다.
// 사용법: node scripts/images/icons.mjs [--check]
//   --check: 파일을 쓰지 않고, 원본에서 다시 그린 것과 다른 아이콘마다 `<파일> stale` 한 줄을 쓴다.
//   종료 코드: --check에서 다른 아이콘이 있으면 1, 그 밖에는 0.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import sharp from 'sharp';
import { readIfPresent, ROOT, writeAtomic } from './rules.mjs';

const SOURCE = 'assets/app-icon.svg';
export const FOLDER = 'public/icons';

/**
 * inset은 512 크기의 원본에서 사방으로 잘라 낼 폭, radius는 한 변에 대한 둥근 모서리의 비율이다.
 * maskable은 기기가 가운데 80% 원만 남길 수 있어 자르지 않고, 원본의 그림이 그 원 안에 들어 있다.
 * apple-touch-icon은 iOS가 모서리를 깎고 투명한 곳을 검게 칠하므로 네모로 꽉 채운다.
 */
const ICONS = [
  { name: 'icon-192.png', size: 192, inset: 56, radius: 0.22 },
  { name: 'icon-512.png', size: 512, inset: 56, radius: 0.22 },
  { name: 'maskable-512.png', size: 512, inset: 0, radius: 0 },
  { name: 'apple-touch-icon.png', size: 180, inset: 56, radius: 0 },
  { name: 'favicon.png', size: 48, inset: 72, radius: 0.22 },
];

function draw(svg, { size, inset, radius }) {
  const side = 512 - 2 * inset;
  const view = `viewBox="${inset} ${inset} ${side} ${side}" width="${size}" height="${size}"`;
  const image = sharp(Buffer.from(svg.replace(/viewBox="[^"]*" width="\d+" height="\d+"/, view)));
  const corners = `<svg width="${size}" height="${size}"><rect width="100%" height="100%" rx="${size * radius}"/></svg>`;
  return (radius ? image.composite([{ input: Buffer.from(corners), blend: 'dest-in' }]) : image.removeAlpha())
    .png({ palette: true, dither: 0, effort: 10 })
    .toBuffer();
}

/** 다른 기기에서 다시 그리면 가장자리의 색이 조금 다를 수 있어 바이트가 아니라 픽셀을 견준다. */
async function looksSame(a, b) {
  const [first, second] = await Promise.all(
    [a, b].map((png) => sharp(png).ensureAlpha().raw().toBuffer()),
  );
  return (
    first.length === second.length &&
    first.every((value, index) => Math.abs(value - second[index]) <= 8)
  );
}

/** 종료 코드를 돌려준다. */
export async function run(args, { root = ROOT, write = console.log } = {}) {
  const { values } = parseArgs({ args, options: { check: { type: 'boolean', default: false } } });
  const svg = readFileSync(path.join(root, SOURCE), 'utf8');
  let exitCode = 0;
  for (const icon of ICONS) {
    const file = path.join(root, FOLDER, icon.name);
    const drawn = await draw(svg, icon);
    if (!values.check) {
      writeAtomic(file, drawn);
      write(`${icon.name} ${drawn.length}바이트`);
      continue;
    }
    const saved = readIfPresent(file);
    if (!saved || !(await looksSame(drawn, saved).catch(() => false))) {
      write(`${icon.name} stale`);
      exitCode = 1;
    }
  }
  return exitCode;
}

if (import.meta.main) process.exitCode = await run(process.argv.slice(2));
