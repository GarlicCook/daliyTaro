import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { parseCheck, parseEslint, parsePlaywright, parseTsc, parseVitest } from './reporters.mjs';
import { runGate } from './run-gate.mjs';

let root;
let dir;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'run-gate-'));
  dir = path.join(root, '.gate', `run-${process.pid}`);
});

afterEach(() => {
  fs.rmSync(root, { recursive: true });
});

async function run(steps, options = {}) {
  const lines = [];
  const exitCode = await runGate({
    root,
    dir,
    steps,
    timeoutMs: 60_000,
    write: (line) => lines.push(line),
    ...options,
  });
  return { exitCode, lines };
}

/** 코드 조각을 실행하는 가짜 단계 */
const fake = (name, code, command = {}) => ({
  name,
  commands: [{ args: ['-e', code], ...command }],
});

/** 보고서 파일을 쓰고 끝나는 가짜 단계 */
function reporting(name, parse, content, exitCode) {
  const report = path.join(root, `${name}.json`);
  const text = typeof content === 'string' ? content : JSON.stringify(content);
  const code = `fs.writeFileSync(${JSON.stringify(report)}, ${JSON.stringify(text)}); process.exit(${exitCode})`;
  return fake(name, code, { report, parse });
}

const vitestReport = (...tests) => ({
  testResults: [
    {
      name: path.join(root, 'src/a.test.ts'),
      status: tests.some(([, status]) => status === 'failed') ? 'failed' : 'passed',
      assertionResults: tests.map(([title, status]) => ({ ancestorTitles: ['묶음'], title, status })),
    },
  ],
});

const playwrightReport = (...tests) => ({
  errors: [],
  suites: [
    {
      title: 'a.spec.ts',
      specs: [],
      suites: [
        {
          title: '묶음',
          specs: tests.map(([title, status]) => ({
            title,
            tests: [{ projectName: 'mobile', status }],
          })),
        },
      ],
    },
  ],
});

const NOISE = "console.log('noise', process.pid); console.error('(node:1) Warning');";

const isAlive = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};

describe('출력', () => {
  test('모두 통과하면 단계마다 PASS 한 줄이고, 하위 프로세스의 출력은 로그에만 남는다', async () => {
    const { exitCode, lines } = await run([fake('one', NOISE), fake('two', NOISE)]);
    expect(lines).toEqual(['GATE tests', 'PASS one', 'PASS two', 'RESULT PASS']);
    expect(exitCode).toBe(0);
    const log = fs.readFileSync(path.join(root, '.gate/last/one.log'), 'utf8');
    expect(log).toMatch(/^noise \d+\n\(node:1\) Warning\n$/);
  });

  test('실패한 테스트 이름을 이름순으로 적고 다음 단계를 계속 실행한다', async () => {
    const report = vitestReport(['나', 'failed'], ['다', 'passed'], ['가', 'failed']);
    const { exitCode, lines } = await run([
      reporting('unit', parseVitest, report, 1),
      fake('next', ''),
    ]);
    expect(lines).toEqual([
      'GATE tests',
      'FAIL unit :: src/a.test.ts > 묶음 > 가',
      'FAIL unit :: src/a.test.ts > 묶음 > 나',
      'PASS next',
      'RESULT FAIL',
    ]);
    expect(exitCode).toBe(1);
  });

  test('한 단계의 명령을 모두 실행해 실패를 합치고, 같은 이름은 한 번만 적는다', async () => {
    const parse = (text) => text.trim().split('\n');
    const args = (name) => ['-e', `console.log('${name}'); process.exit(1)`];
    const commands = ['b', 'a', 'b'].map((name) => ({ args: args(name), parse }));
    const { lines } = await run([{ name: 'assets', commands }]);
    expect(lines).toEqual(['GATE tests', 'FAIL assets :: a', 'FAIL assets :: b', 'RESULT FAIL']);
  });

  test('필요한 단계가 통과하지 못하면 BLOCKED로 적고 실행하지 않는다', async () => {
    const marker = path.join(root, 'ran');
    const e2e = fake('e2e', `fs.writeFileSync(${JSON.stringify(marker)}, '')`);
    const { exitCode, lines } = await run([fake('build', 'process.exit(1)'), { ...e2e, needs: 'build' }]);
    expect(lines).toEqual(['GATE tests', 'FAIL build :: (runner error)', 'BLOCKED e2e', 'RESULT FAIL']);
    expect(exitCode).toBe(1);
    expect(fs.existsSync(marker)).toBe(false);
  });

  test('--quiet: 통과하면 아무것도 출력하지 않는다', async () => {
    const { exitCode, lines } = await run([fake('one', NOISE)], { quiet: true });
    expect(lines).toEqual([]);
    expect(exitCode).toBe(0);
  });

  test('--quiet: 실패하면 보통 때와 같은 FAIL 줄만 출력한다', async () => {
    const steps = [
      reporting('unit', parseVitest, vitestReport(['나', 'failed'], ['가', 'failed']), 1),
      fake('build', 'process.exit(1)'),
      { ...fake('e2e', ''), needs: 'build' },
      fake('next', NOISE),
    ];
    const normal = await run(steps);
    const quiet = await run(steps, { quiet: true });
    expect(quiet.exitCode).toBe(1);
    expect(quiet.lines).toEqual(normal.lines.filter((line) => line.startsWith('FAIL ')));
    expect(quiet.lines).toHaveLength(3);
  });
});

describe('함께 실행', () => {
  const sleep = (ms) => `await new Promise((resolve) => setTimeout(resolve, ${ms}));`;
  const mark = (name) => `fs.writeFileSync(${JSON.stringify(path.join(root, name))}, '');`;
  const waitFor = (name) =>
    `while (!fs.existsSync(${JSON.stringify(path.join(root, name))})) { ${sleep(20)} }`;
  const fakeAsync = (name, code) => fake(name, `(async () => { ${code} })()`);

  test('먼저 끝난 단계도 제 차례에 적는다', async () => {
    // 뒤에 있는 단계가 끝나야 앞 단계가 끝난다. 함께 실행하지 않으면 제한 시간에 걸린다.
    const { exitCode, lines } = await run(
      [
        fakeAsync('one', `${waitFor('two')} process.exit(1);`),
        fakeAsync('two', `${waitFor('three')} ${mark('two')}`),
        fakeAsync('three', `${mark('three')} process.exit(1);`),
      ],
      { jobs: 3 },
    );
    expect(lines).toEqual([
      'GATE tests',
      'FAIL one :: (runner error)',
      'PASS two',
      'FAIL three :: (runner error)',
      'RESULT FAIL',
    ]);
    expect(exitCode).toBe(1);
  });

  test('몇 개를 함께 실행하든 출력이 같다', async () => {
    const steps = [
      reporting('unit', parseVitest, vitestReport(['나', 'failed'], ['가', 'failed']), 1),
      fake('lint', NOISE),
      fake('build', 'process.exit(1)'),
      { ...fake('e2e', ''), needs: 'build' },
      fake('next', NOISE),
    ];
    for (const quiet of [false, true]) {
      const serial = await run(steps, { quiet });
      for (const jobs of [2, 5]) expect(await run(steps, { quiet, jobs })).toEqual(serial);
    }
  });

  test('jobs보다 많이 함께 실행하지 않고, needs가 있는 단계는 나머지가 모두 끝난 뒤 실행한다', async () => {
    const record = path.join(root, 'record');
    const add = (text) => `fs.appendFileSync(${JSON.stringify(record)}, '${text}');`;
    const busy = (name) => fakeAsync(name, `${add('+')} ${sleep(300)} ${add('-')}`);
    const { exitCode } = await run(
      [busy('one'), { ...busy('last'), needs: 'one' }, busy('two'), busy('three'), busy('four')],
      { jobs: 2 },
    );
    expect(exitCode).toBe(0);
    const text = fs.readFileSync(record, 'utf8');
    expect(text).toHaveLength(10);
    let count = 0;
    const counts = [...text].map((each) => (count += each === '+' ? 1 : -1));
    expect(Math.max(...counts)).toBeLessThanOrEqual(2);
    expect(counts.slice(-3)).toEqual([0, 1, 0]);
  });
});

describe('판정', () => {
  test('JSON 보고서가 없거나 깨졌으면 종료 코드와 상관없이 (runner error)', async () => {
    const report = path.join(root, 'none.json');
    const { exitCode, lines } = await run([
      fake('missing', '', { report, parse: parseVitest }),
      reporting('broken', parseVitest, '{', 0),
    ]);
    expect(lines).toEqual([
      'GATE tests',
      'FAIL missing :: (runner error)',
      'FAIL broken :: (runner error)',
      'RESULT FAIL',
    ]);
    expect(exitCode).toBe(1);
  });

  test('보고서에 실패가 없어도 종료 코드가 0이 아니면 (runner error)', async () => {
    const { lines } = await run([reporting('unit', parseVitest, vitestReport(['가', 'passed']), 1)]);
    expect(lines).toContain('FAIL unit :: (runner error)');
  });

  test('건너뛴 테스트는 종료 코드가 0이어도 실패다', async () => {
    const unit = vitestReport(['가', 'skipped'], ['나', 'todo'], ['다', 'passed']);
    const e2e = playwrightReport(['가', 'skipped'], ['나', 'expected']);
    const { exitCode, lines } = await run([
      reporting('unit', parseVitest, unit, 0),
      reporting('e2e', parsePlaywright, e2e, 0),
    ]);
    expect(lines).toEqual([
      'GATE tests',
      'FAIL unit :: src/a.test.ts > 묶음 > 가 (skipped)',
      'FAIL unit :: src/a.test.ts > 묶음 > 나 (todo)',
      'FAIL e2e :: [mobile] a.spec.ts > 묶음 > 가 (skipped)',
      'RESULT FAIL',
    ]);
    expect(exitCode).toBe(1);
  });

  test('테스트가 0건이면 종료 코드가 0이어도 실패다', async () => {
    const { exitCode, lines } = await run([
      reporting('unit', parseVitest, { testResults: [] }, 0),
      reporting('e2e', parsePlaywright, { suites: [], errors: [] }, 0),
    ]);
    expect(lines).toEqual([
      'GATE tests',
      'FAIL unit :: (no tests)',
      'FAIL e2e :: (no tests)',
      'RESULT FAIL',
    ]);
    expect(exitCode).toBe(1);
  });
});

describe('보고서 읽기', () => {
  test('Vitest: 불러오지 못한 파일은 파일 이름으로 적는다', () => {
    const file = { name: path.join(root, 'src/b.test.ts'), status: 'failed', assertionResults: [] };
    expect(parseVitest(JSON.stringify({ testResults: [file] }), root)).toEqual([
      'src/b.test.ts (load error)',
    ]);
  });

  test('Playwright: 실패 이름에 프로젝트를 붙이고, 전체 오류는 (runner error)로 적는다', () => {
    const report = playwrightReport(['가', 'unexpected'], ['나', 'expected']);
    expect(parsePlaywright(JSON.stringify(report))).toEqual(['[mobile] a.spec.ts > 묶음 > 가']);
    expect(parsePlaywright(JSON.stringify({ suites: [], errors: [{}] }))).toEqual(['(runner error)']);
  });

  test('tsc: 오류 줄에서 파일과 코드만 남긴다', () => {
    const text = [
      "src/app.tsx(3,7): error TS2322: Type 'string' is not assignable to type 'number'.",
      '  이어지는 설명 줄',
      "error TS18003: No inputs were found in config file 'tsconfig.json'.",
    ].join('\n');
    expect(parseTsc(text)).toEqual(['src/app.tsx TS2322', 'tsconfig.json TS18003']);
  });

  test('검사기: 위반 줄만 남기고 경고와 예외 내용은 버린다', () => {
    const text = [
      'cups-07 output',
      'public/cards extra-file',
      '(node:1) Warning: 경고',
      'file:///home/me/scripts/images/check.mjs:10',
      'Error: boom',
      '    at run (file:///home/me/scripts/images/check.mjs:10:3)',
      'Node.js v24.21.0',
    ].join('\n');
    expect(parseCheck(text)).toEqual(['cups-07 output', 'public/cards extra-file']);
  });

  test('ESLint: 경고도 실패로 적는다', () => {
    const messages = [{ ruleId: 'no-undef', severity: 2 }, { ruleId: null, severity: 1 }];
    const text = JSON.stringify([
      { filePath: path.join(root, 'src/a.ts'), messages },
      { filePath: path.join(root, 'src/b.ts'), messages: [] },
    ]);
    expect(parseEslint(text, root)).toEqual(['src/a.ts no-undef', 'src/a.ts (parse error)']);
  });
});

describe('끝내기', () => {
  /** 손자 프로세스를 띄우고 끝나지 않는 단계. 두 프로세스의 번호를 남긴다. */
  const hanging = (name) => {
    const hang = 'setTimeout(() => {}, 120_000);';
    return fake(
      name,
      `
      const child = child_process.spawn(process.execPath, ['-e', ${JSON.stringify(hang)}]);
      child.once('spawn', () => fs.appendFileSync(${JSON.stringify(path.join(root, 'pids'))}, process.pid + ' ' + child.pid + ' '));
      ${hang}`,
    );
  };
  const startedPids = () => {
    const file = path.join(root, 'pids');
    return fs.existsSync(file) ? fs.readFileSync(file, 'utf8').trim().split(' ').map(Number) : [];
  };
  const expectAllDead = () =>
    expect.poll(() => startedPids().filter(isAlive), { timeout: 10_000 }).toEqual([]);

  test('제한 시간을 넘기면 손자 프로세스까지 끝내고, 끝내지 못한 단계를 모두 (timeout)으로 적는다', async () => {
    const steps = [hanging('one'), hanging('two'), fake('next', '')];
    const { exitCode, lines } = await run(steps, { jobs: 2, timeoutMs: 10_000 });
    expect(lines).toEqual([
      'GATE tests',
      'FAIL one :: (timeout)',
      'FAIL two :: (timeout)',
      'FAIL next :: (timeout)',
      'RESULT FAIL',
    ]);
    expect(exitCode).toBe(1);
    expect(startedPids()).toHaveLength(4);
    await expectAllDead();
  });

  test('게이트를 끝내라는 신호를 받으면 함께 돌던 단계를 모두 끝낸다', async () => {
    const steps = [hanging('one'), hanging('two')];
    const options = JSON.stringify({ root, dir, steps, jobs: 2, timeoutMs: 60_000 });
    const runner = JSON.stringify(path.join(import.meta.dirname, 'run-gate.mjs'));
    const gate = spawn(process.execPath, [
      '--input-type=module',
      '-e',
      `const { runGate } = await import(${runner}); await runGate(${options});`,
    ]);
    try {
      await expect.poll(startedPids, { timeout: 30_000 }).toHaveLength(4);
      gate.kill('SIGTERM');
      expect(await once(gate, 'exit')).toEqual([143, null]);
      await expectAllDead();
    } finally {
      gate.kill('SIGKILL');
    }
  });
});

describe('실행 폴더', () => {
  test('살아 있는 다른 실행의 폴더는 두고, 끝난 폴더는 이번 실행을 포함해 최근 3개만 남긴다', async () => {
    const other = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 120_000)']);
    try {
      await once(other, 'spawn');
      // Linux의 PID 상한(4,194,304)보다 커서 살아 있을 수 없는 번호
      const finished = [9_000_001, 9_000_002, 9_000_003, 9_000_004];
      const live = `run-${other.pid}`;
      [live, ...finished.map((pid) => `run-${pid}`)].forEach((name, index) => {
        const folder = path.join(root, '.gate', name);
        fs.mkdirSync(folder, { recursive: true });
        fs.utimesSync(folder, 1_000 + index, 1_000 + index);
      });

      await run([fake('one', '')]);

      expect(fs.readdirSync(path.join(root, '.gate')).sort()).toEqual(
        ['last', live, path.basename(dir), 'run-9000003', 'run-9000004'].sort(),
      );
      expect(fs.readlinkSync(path.join(root, '.gate/last'))).toBe(path.basename(dir));
    } finally {
      other.kill('SIGKILL');
    }
  });
});
