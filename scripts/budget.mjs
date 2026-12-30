// 빌드 결과의 용량이 예산 안에 있는지 검사한다. 네트워크를 쓰지 않는다. 1 KB는 1,000바이트다.
// 사용법: node scripts/budget.mjs [--dist dist] [--detail]
//   stdout: 위반마다 `<대상> <규칙>` 한 줄(예: js gzip). 실행할 때마다 같다.
//     bytes, gzip: 상한을 넘음. missing: 잴 파일이 없음(경로가 틀렸거나 빌드가 덜 됨)
//   stderr: --detail을 주면 잰 값을 쓴다.
//   종료 코드: 위반이 없으면 0, 있으면 1.
import { globSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { gzipSync } from 'node:zlib';
import { readIfPresent } from './images/rules.mjs';

const MAX = {
  precache: 6_000_000,
  cards: 4_900_000,
  card: 90_000,
  js: 110_000,
  content: 130_000,
  fonts: 200_000,
};

const bytes = (data) => data.length;
const gzip = (data) => gzipSync(data, { level: 9 }).length;

/** 서비스 워커가 설치할 때 받는 파일. sw.js 안의 목록에서 읽는다. */
function precachedFiles(dist) {
  const source = readIfPresent(path.join(dist, 'sw.js'))?.toString() ?? '';
  return [...new Set([...source.matchAll(/\burl:"([^"]+)"/g)].map(([, url]) => url))];
}

/** 종료 코드를 돌려준다. */
export function run(args, { write = console.log, warn = console.error } = {}) {
  const { values } = parseArgs({
    args,
    options: {
      dist: { type: 'string', default: 'dist' },
      detail: { type: 'boolean', default: false },
    },
  });
  const { dist } = values;
  const violations = [];

  /** files의 합계가 max를 넘는지 본다. maxEach를 주면 한 파일씩도 본다. */
  function check(name, files, measure, max, maxEach = Infinity) {
    const sizes = files.map((file) => ({ file, size: measure(readFileSync(path.join(dist, file))) }));
    const total = sizes.reduce((sum, { size }) => sum + size, 0);
    if (files.length === 0) violations.push(`${name} missing`);
    if (total > max) violations.push(`${name} ${measure.name}`);
    for (const { file, size } of sizes) if (size > maxEach) violations.push(`${file} ${measure.name}`);
    if (values.detail) {
      const largest = Math.max(0, ...sizes.map(({ size }) => size));
      warn(
        `${name} ${measure.name}: ${total} / ${max} (파일 ${files.length}개, 가장 큰 것 ${largest})`,
      );
    }
  }
  const find = (pattern) => globSync(pattern, { cwd: dist }).sort();

  check('precache', precachedFiles(dist), bytes, MAX.precache);
  check('cards', find('cards/*'), bytes, MAX.cards, MAX.card);
  // 앱이 받는 것만이 아니라 서비스 워커의 코드까지 모두 센다.
  check('js', find('**/*.js'), gzip, MAX.js);
  check('content', find('assets/*.json'), gzip, MAX.content);
  check('fonts', find('**/*.woff2'), bytes, MAX.fonts);

  for (const line of violations) write(line);
  return violations.length === 0 ? 0 : 1;
}

if (import.meta.main) process.exitCode = run(process.argv.slice(2));
