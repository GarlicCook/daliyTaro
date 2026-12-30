import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { run } from './check.mjs';
import {
  ATTRIBUTION,
  CARD_BACK,
  descriptionUrl,
  digest,
  isLicensed,
  MANIFEST,
  originalPath,
  outputPath,
  ROOT,
} from './rules.mjs';

let root;

beforeEach(() => {
  root = mkdtempSync(path.join(os.tmpdir(), 'images-check-'));
  for (const folder of ['assets', 'public']) {
    cpSync(path.join(ROOT, folder), path.join(root, folder), { recursive: true });
  }
});

afterEach(() => {
  rmSync(root, { recursive: true });
});

const read = (file) => readFileSync(path.join(root, file));
const write = (file, data) => writeFileSync(path.join(root, file), data);

async function check() {
  const lines = [];
  const exitCode = await run([], { root, write: (line) => lines.push(line) });
  return { exitCode, lines };
}

test('저장소의 그림은 통과하고 아무것도 출력하지 않는다', async () => {
  expect(await check()).toEqual({ exitCode: 0, lines: [] });
});

test('망가진 곳마다 대상과 규칙 이름을 이름순으로 적는다', async () => {
  const manifest = JSON.parse(read(MANIFEST));
  const entry = (id) => manifest.find(({ cardId }) => cardId === id);
  const replaceOutput = (id, data) => {
    write(outputPath(id), data);
    entry(id).outputSha256 = digest('sha256', data);
  };

  entry('major-00').commonsTitle = entry('major-01').commonsTitle;
  entry('major-01').license = 'CC BY-SA 4.0';
  write(originalPath('major-02'), read(originalPath('major-03')));
  write(outputPath('major-03'), read(outputPath('major-02')));
  entry('major-04').outputSource = entry('major-05').outputSource;
  const small = { width: 56, height: 96, channels: 3, background: '#fff' };
  replaceOutput('major-05', await sharp({ create: small }).avif().toBuffer());
  const padded = Buffer.concat([read(outputPath('major-06')), Buffer.alloc(5_000_000)]);
  replaceOutput('major-06', padded);
  rmSync(path.join(root, originalPath('major-07')));
  write(MANIFEST, JSON.stringify(manifest.filter(({ cardId }) => cardId !== 'major-08')));

  const url = `${descriptionUrl(entry('major-09').commonsTitle)}\n`;
  const attribution = read(ATTRIBUTION).toString();
  write(ATTRIBUTION, attribution.replace(url, '\n').replace('Saskia Jansen', ''));
  write('public/cards/left-over.avif.tmp', '');
  const oneSided = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 560 960"><rect width="560" height="40"/>${' '.repeat(20_000)}</svg>`;
  write(CARD_BACK.source, oneSided);

  expect(await check()).toEqual({
    exitCode: 1,
    lines: [
      'card-back.svg bytes',
      'card-back.svg copy',
      'card-back.svg rotation',
      'cards-manifest.json length',
      'major-00 title',
      'major-01 license',
      'major-02 original',
      'major-03 output',
      'major-04 stale',
      'major-05 format',
      'major-06 bytes',
      'major-07 original',
      'major-08 manifest',
      'major-09 attribution',
      'public/ATTRIBUTION.txt credit',
      'public/cards bytes',
      'public/cards extra-file',
    ],
  });
});

test('라이선스 조건은 네 가지가 모두 맞아야 한다', () => {
  const good = {
    license: 'Public domain',
    licenseCode: 'pd',
    artist: 'Pamela Colman Smith',
    description: 'an original 1909 deck',
  };
  expect(isLicensed(good)).toBe(true);
  for (const field of Object.keys(good)) {
    expect(isLicensed({ ...good, [field]: 'other' }), field).toBe(false);
  }
});
