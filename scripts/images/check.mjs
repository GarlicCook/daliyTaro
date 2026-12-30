// 카드 그림 78장, 출처 문서, 카드 뒷면을 검사한다. 네트워크를 쓰지 않는다.
// 사용법: node scripts/images/check.mjs [--detail]
//   stdout: 위반마다 `<대상> <규칙>` 한 줄(예: cups-07 output). 이름순이고 실행할 때마다 같다.
//   stderr: --detail을 주면 잰 값을 쓴다.
//   종료 코드: 위반이 없으면 0, 있으면 1.
import { existsSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import sharp from 'sharp';
import {
  ATTRIBUTION,
  CARD_BACK,
  CARDS,
  commonsTitle,
  descriptionUrl,
  digest,
  isLicensed,
  originalPath,
  OUTPUT,
  outputPath,
  outputSource,
  readIfPresent,
  readManifest,
  ROOT,
} from './rules.mjs';

const LIMITS = { cardBytes: 90_000, totalBytes: 4_900_000, backBytes: 20_000, backRotation: 0.01 };
const CREDITS = ['Pamela Colman Smith', '1909', 'Saskia Jansen'];

async function isExpectedImage(data) {
  try {
    const { format, compression, width, height } = await sharp(data).metadata();
    return (
      format === 'heif' &&
      compression === 'av1' &&
      width === OUTPUT.width &&
      height === OUTPUT.height
    );
  } catch {
    return false;
  }
}

/** 렌더링과 그것을 180° 돌린 것의 픽셀 평균 차이(0~1). 픽셀 순서를 뒤집으면 180° 돌린 그림이 된다. */
async function rotationDifference(svg) {
  const { data, info } = await sharp(svg)
    .resize(OUTPUT.width, OUTPUT.height)
    .raw()
    .toBuffer({ resolveWithObject: true });
  const pixels = info.width * info.height;
  let sum = 0;
  for (let index = 0; index < pixels; index += 1) {
    for (let channel = 0; channel < info.channels; channel += 1) {
      const here = data[index * info.channels + channel];
      const opposite = data[(pixels - 1 - index) * info.channels + channel];
      sum += Math.abs(here - opposite);
    }
  }
  return sum / data.length / 255;
}

/** 종료 코드를 돌려준다. */
export async function run(args, { root = ROOT, write = console.log, warn = console.error } = {}) {
  const { values } = parseArgs({ args, options: { detail: { type: 'boolean', default: false } } });
  const read = (file) => readIfPresent(path.join(root, file));
  const violations = new Set();
  const expect = (holds, target, rule) => {
    if (!holds) violations.add(`${target} ${rule}`);
  };

  const manifest = readManifest(root);
  const attribution = read(ATTRIBUTION)?.toString() ?? '';
  const sizes = [];
  expect(manifest.length === CARDS.length, 'cards-manifest.json', 'length');
  for (const card of CARDS) {
    const { id } = card;
    const entry = manifest.find(({ cardId }) => cardId === id);
    if (!entry) {
      violations.add(`${id} manifest`);
      continue;
    }
    const title = commonsTitle(card);
    const original = read(originalPath(id));
    const output = read(outputPath(id));
    sizes.push({ id, original: original?.length ?? 0, output: output?.length ?? 0 });
    expect(entry.commonsTitle === title, id, 'title');
    expect(isLicensed(entry), id, 'license');
    expect(original && digest('sha1', original) === entry.sha1, id, 'original');
    expect(output && digest('sha256', output) === entry.outputSha256, id, 'output');
    expect(entry.outputSource === outputSource(entry.sha1), id, 'stale');
    expect(output && (await isExpectedImage(output)), id, 'format');
    expect(output && output.length <= LIMITS.cardBytes, id, 'bytes');
    expect(attribution.split(/\s/).includes(descriptionUrl(title)), id, 'attribution');
  }
  const total = (key) => sizes.reduce((sum, size) => sum + size[key], 0);
  expect(total('output') <= LIMITS.totalBytes, 'public/cards', 'bytes');

  // 남은 파일은 배포물과 오프라인 캐시에 그대로 들어간다.
  for (const pathOf of [originalPath, outputPath]) {
    const folder = path.dirname(pathOf(''));
    const known = CARDS.map(({ id }) => path.basename(pathOf(id)));
    const found = existsSync(path.join(root, folder)) ? readdirSync(path.join(root, folder)) : [];
    expect(found.every((name) => known.includes(name)), folder, 'extra-file');
  }
  for (const credit of CREDITS) expect(attribution.includes(credit), ATTRIBUTION, 'credit');

  const back = read(CARD_BACK.source);
  const rotation = back ? await rotationDifference(back) : 1;
  expect(back && back.length <= LIMITS.backBytes, 'card-back.svg', 'bytes');
  expect(rotation <= LIMITS.backRotation, 'card-back.svg', 'rotation');
  expect(back && read(CARD_BACK.output)?.equals(back), 'card-back.svg', 'copy');

  for (const line of [...violations].sort()) write(line);
  if (values.detail) {
    const largest = sizes.toSorted((a, b) => b.output - a.output)[0];
    warn(`원본 ${sizes.length}장 ${total('original')}바이트`);
    warn(`변환본 ${sizes.length}장 ${total('output')}바이트, 최대 ${largest?.id} ${largest?.output}`);
    warn(`카드 뒷면 ${back?.length}바이트, 180° 차이 ${(rotation * 100).toFixed(3)}%`);
  }
  return violations.size === 0 ? 0 : 1;
}

if (import.meta.main) process.exitCode = await run(process.argv.slice(2));
