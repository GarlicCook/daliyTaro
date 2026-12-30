// 글꼴 파일에 화면에 나올 글자가 모두 있는지 검사한다. 네트워크를 쓰지 않는다.
// 사용법: node scripts/fonts/check.mjs [--detail]
//   stdout: 위반마다 `<대상> <규칙>` 한 줄(예: song-myung.woff2 missing-characters). 실행할 때마다 같다.
//   stderr: --detail을 주면 빠진 글자와 크기를 쓴다.
//   종료 코드: 위반이 없으면 0, 있으면 1. bytes 말고는 node scripts/fonts/subset.mjs로 고친다.
import path from 'node:path';
import { parseArgs } from 'node:util';
import { readIfPresent, ROOT } from '../images/rules.mjs';
import { FOLDER, missingCharacters, outputPath, requiredCharacters } from './rules.mjs';

const TOTAL_BYTES = 200_000;

/** 종료 코드를 돌려준다. */
export function run(args, { root = ROOT, write = console.log, warn = console.error } = {}) {
  const { values } = parseArgs({ args, options: { detail: { type: 'boolean', default: false } } });
  const detail = values.detail ? warn : () => {};
  const violations = [];
  let total = 0;
  for (const [font, required] of Object.entries(requiredCharacters(root))) {
    const file = path.basename(outputPath(font));
    const missing = missingCharacters(root, font, required);
    if (missing === null) violations.push(`${file} sha256`);
    else if (missing.length > 0) violations.push(`${file} missing-characters`);

    const bytes = readIfPresent(path.join(root, outputPath(font)))?.length ?? 0;
    total += bytes;
    const found = missing ? `빠진 글자: ${missing.join(' ') || '없음'}` : 'coverage.json에 적힌 파일이 아님';
    detail(`${file} ${bytes}바이트, 필요한 글자 ${[...required].length}개, ${found}`);
  }
  if (total > TOTAL_BYTES) violations.push(`${FOLDER} bytes`);
  detail(`합계 ${total}바이트`);

  for (const line of violations) write(line);
  return violations.length === 0 ? 0 : 1;
}

if (import.meta.main) process.exitCode = run(process.argv.slice(2));
