// `tests` 게이트. node만 PATH에 있으면 실행된다.
// 사용법: node scripts/gate/tests.mjs [--quiet]
//   --quiet: 통과하면 아무것도 출력하지 않고, 실패하면 FAIL 줄만 출력한다.
// 단계별 로그와 걸린 시간은 .gate/last/*.log에 있다.
import path from 'node:path';
import { parseArgs } from 'node:util';
import { startServer } from '../serve-dist.mjs';
import { parseCheck, parseEslint, parsePlaywright, parseTsc, parseVitest } from './reporters.mjs';
import { runGate } from './run-gate.mjs';

const TIMEOUT_MS = 540_000;
// 코어 4개인 PC에서 1, 2, 3, 5개를 재서 정했다. 5개는 서로 느려져 3개보다 빠르지 않았다.
const JOBS = 3;

const { values } = parseArgs({ options: { quiet: { type: 'boolean', default: false } } });

const root = path.resolve(import.meta.dirname, '../..');
const dir = path.join(root, '.gate', `run-${process.pid}`);
const dist = path.join(dir, 'dist');
const report = (name) => path.join(dir, `${name}.json`);

// 빈 포트를 게이트가 끝날 때까지 직접 잡고 있어, 동시에 실행한 게이트끼리 포트가 겹치지 않는다.
const server = await startServer({ root: dist, port: 0 });

/** 출력 순서. 단계를 더하려면 여기에 항목 하나를 넣는다. needs가 없는 단계는 JOBS개까지 함께 실행된다. */
const steps = [
  {
    name: 'typecheck',
    commands: [{ args: ['node_modules/typescript/bin/tsc', '--pretty', 'false'], parse: parseTsc }],
  },
  {
    name: 'lint',
    commands: [
      {
        args: ['node_modules/eslint/bin/eslint.js', '.', '-f', 'json', '-o', report('lint')],
        report: report('lint'),
        parse: parseEslint,
      },
    ],
  },
  {
    name: 'assets',
    commands: [
      { args: ['scripts/images/check.mjs'], parse: parseCheck },
      { args: ['scripts/images/icons.mjs', '--check'], parse: parseCheck },
      { args: ['scripts/fonts/check.mjs'], parse: parseCheck },
    ],
  },
  {
    name: 'content',
    commands: [{ args: ['scripts/content/check.mjs'], parse: parseCheck }],
  },
  {
    name: 'unit',
    commands: [
      {
        args: [
          'node_modules/vitest/vitest.mjs',
          'run',
          '--allowOnly=false',
          // 켜 두면 모든 실행이 node_modules/.vitest-cache를 함께 쓴다.
          '--fsModuleCache=false',
          '--reporter=json',
          `--outputFile=${report('unit')}`,
        ],
        env: { GATE_DIR: dir },
        report: report('unit'),
        parse: parseVitest,
      },
    ],
  },
  {
    name: 'build',
    commands: [
      {
        args: ['node_modules/vite/bin/vite.js', 'build', '--outDir', dist],
        env: { GATE_DIR: dir },
      },
    ],
  },
  {
    name: 'budget',
    needs: 'build',
    commands: [{ args: ['scripts/budget.mjs', '--dist', dist], parse: parseCheck }],
  },
  {
    name: 'e2e',
    needs: 'build',
    commands: [
      {
        args: [
          'node_modules/@playwright/test/cli.js',
          'test',
          '--forbid-only',
          '--reporter=json',
          '--output',
          path.join(dir, 'e2e'),
        ],
        env: {
          E2E_PORT: String(server.port),
          E2E_DIST: dist,
          PLAYWRIGHT_JSON_OUTPUT_FILE: report('e2e'),
        },
        report: report('e2e'),
        parse: parsePlaywright,
      },
    ],
  },
];

process.exitCode = await runGate({
  root,
  dir,
  steps,
  timeoutMs: TIMEOUT_MS,
  jobs: JOBS,
  quiet: values.quiet,
});
await server.close();
