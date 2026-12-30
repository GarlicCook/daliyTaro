// 원본 글꼴(@fontsource, SIL OFL 1.1)에서 필요한 글자만 남겨 src/assets/fonts에 쓴다. 네트워크를 쓰지 않는다.
// 사용법: node scripts/fonts/subset.mjs
//   이미 필요한 글자가 모두 있는 글꼴은 다시 만들지 않는다.
//   원본에 없는 글자가 문구에 있으면 그 글자를 알리고 아무것도 쓰지 않는다. 그 글자는 문구에서 빼야 한다.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import subsetFont from 'subset-font';
import { digest, ROOT, writeAtomic } from '../images/rules.mjs';
import {
  COVERAGE,
  missingCharacters,
  outputPath,
  readCoverage,
  requiredCharacters,
} from './rules.mjs';

const require = createRequire(import.meta.url);

/** 원본 글꼴. korean 파일에는 라틴 문자도 들어 있다. */
function readSource(font) {
  const file = require.resolve(`@fontsource/${font}/files/${font}-korean-400-normal.woff2`);
  const { version } = require(`@fontsource/${font}/package.json`);
  return { name: `@fontsource/${font}@${version}`, data: readFileSync(file) };
}

/** 글꼴에 실제로 들어 있는 글자. cmap 표의 형식 4(유니코드 BMP)를 읽는다. */
function charactersOf(sfnt) {
  const view = new DataView(sfnt.buffer, sfnt.byteOffset, sfnt.byteLength);
  const tables = Array.from({ length: view.getUint16(4) }, (_, index) => 12 + index * 16);
  const cmap = view.getUint32(tables.find((at) => sfnt.toString('latin1', at, at + 4) === 'cmap') + 8);
  const encodings = Array.from({ length: view.getUint16(cmap + 2) }, (_, index) =>
    cmap + view.getUint32(cmap + 4 + index * 8 + 4));
  const format4 = encodings.find((at) => view.getUint16(at) === 4);
  const size = view.getUint16(format4 + 6);
  const characters = [];
  for (let segment = 0; segment < size; segment += 2) {
    const last = view.getUint16(format4 + 14 + segment);
    const first = view.getUint16(format4 + 16 + size + segment);
    const delta = view.getUint16(format4 + 16 + size * 2 + segment);
    const offsetAt = format4 + 16 + size * 3 + segment;
    const offset = view.getUint16(offsetAt);
    for (let code = first; code <= last && code !== 0xffff; code += 1) {
      const glyph = offset === 0 ? code + delta : view.getUint16(offsetAt + offset + (code - first) * 2);
      if ((glyph & 0xffff) !== 0) characters.push(String.fromCharCode(code));
    }
  }
  return characters.join('');
}

/** 종료 코드를 돌려준다. */
export async function run({ root = ROOT, write = console.log, warn = console.error } = {}) {
  const coverage = readCoverage(root);
  const made = [];
  for (const [font, required] of Object.entries(requiredCharacters(root))) {
    const source = readSource(font);
    const isCurrent =
      coverage[font]?.source === source.name &&
      missingCharacters(root, font, required, coverage)?.length === 0;
    if (isCurrent) {
      write(`${font}: 그대로 둠`);
      continue;
    }
    const sfnt = await subsetFont(source.data, required, { targetFormat: 'truetype' });
    const characters = charactersOf(sfnt);
    const absent = [...required].filter((character) => !characters.includes(character));
    if (absent.length > 0) {
      warn(`${font}: 원본 글꼴에 없는 글자가 있어요: ${absent.join(' ')}`);
      return 1;
    }
    const data = await subsetFont(sfnt, characters, { targetFormat: 'woff2' });
    made.push({ font, data });
    coverage[font] = { source: source.name, sha256: digest('sha256', data), characters };
    write(`${font}: 글자 ${characters.length}개, ${data.length}바이트`);
  }
  // 도중에 멈추면 coverage.json의 sha256이 파일과 어긋나 검사가 실패하고, 다시 실행하면 새로 만든다.
  for (const { font, data } of made) writeAtomic(path.join(root, outputPath(font)), data);
  if (made.length > 0) {
    writeAtomic(path.join(root, COVERAGE), `${JSON.stringify(coverage, null, 2)}\n`);
  }
  return 0;
}

if (import.meta.main) process.exitCode = await run();
