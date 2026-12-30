// 게이트 단계를 실행하고 정해진 형식으로만 출력한다. 여러 단계를 함께 실행해도 출력은 언제나 steps의 순서다.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { RUNNER_ERROR } from './reporters.mjs';

const TIMEOUT = '(timeout)';
const KEPT_RUNS = 3;
const SIGNALS = ['SIGINT', 'SIGTERM', 'SIGHUP'];

/** 지금 돌고 있는 자식 */
const running = new Set();

/**
 * @typedef {object} Command
 * @property {string[]} args node에 넘길 인자. 첫 값은 도구의 JS 진입점
 * @property {Record<string, string>} [env] 더할 환경 변수
 * @property {string} [report] parse가 읽을 파일. 없으면 단계 로그
 * @property {(text: string, root: string) => string[]} [parse] 실패 이름 목록. 없으면 종료 코드로만 판정
 *
 * @typedef {object} Step
 * @property {string} name
 * @property {string} [needs] 이 단계가 통과하지 못했으면 실행하지 않고 BLOCKED로 적음. needs가 있는 단계는 없는
 *   단계가 모두 끝난 뒤 하나씩 실행함
 * @property {Command[]} commands
 */

/**
 * 종료 코드(0 또는 1)를 돌려준다.
 * @param {object} options
 * @param {string} options.root 저장소 경로. 모든 명령의 작업 폴더
 * @param {string} options.dir 이 실행의 폴더(run-<pid>). 로그를 여기에 둠
 * @param {Step[]} options.steps
 * @param {number} options.timeoutMs 모든 단계를 합친 제한 시간
 * @param {number} [options.jobs] needs가 없는 단계를 한 번에 몇 개까지 함께 실행할지
 * @param {boolean} [options.quiet] FAIL 줄만 출력
 * @param {(line: string) => void} [options.write]
 */
export async function runGate({
  root,
  dir,
  steps,
  timeoutMs,
  jobs = 1,
  quiet = false,
  write = console.log,
}) {
  const startedAt = performance.now();
  const deadline = startedAt + timeoutMs;
  const secondsSince = (time) => `${((performance.now() - time) / 1000).toFixed(1)}s`;
  const say = quiet ? () => {} : write;
  const notPassed = new Set();
  /** 끝난 단계의 결과. 앞 단계가 모두 끝난 것까지만 steps의 순서대로 적는다. */
  const results = new Map();
  let printed = 0;

  async function run(step) {
    const stepStartedAt = performance.now();
    const isBlocked = notPassed.has(step.needs);
    const failures = isBlocked ? [] : await runStep(step, { root, dir, deadline });
    if (isBlocked || failures.length > 0) notPassed.add(step.name);
    results.set(step, { isBlocked, failures, time: secondsSince(stepStartedAt) });
    for (; results.has(steps[printed]); printed++) print(steps[printed]);
  }

  function print(step) {
    const { isBlocked, failures } = results.get(step);
    if (isBlocked) say(`BLOCKED ${step.name}`);
    else if (failures.length === 0) say(`PASS ${step.name}`);
    for (const failure of failures) write(`FAIL ${step.name} :: ${failure}`);
  }

  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  for (const signal of SIGNALS) process.on(signal, stopAll);

  say('GATE tests');
  const independent = steps.filter(({ needs }) => !needs);
  const work = async () => {
    for (let step; (step = independent.shift()); ) await run(step);
  };
  await Promise.all(Array.from({ length: jobs }, work));
  for (const step of steps.filter(({ needs }) => needs)) await run(step);

  for (const signal of SIGNALS) process.off(signal, stopAll);
  const timings = steps.map((step) => `${step.name} ${results.get(step).time}\n`);
  timings.push(`total ${secondsSince(startedAt)}\n`);
  fs.writeFileSync(path.join(dir, 'timings.log'), timings.join(''));
  publishAsLast(dir);
  pruneFinishedRuns(dir);
  say(notPassed.size === 0 ? 'RESULT PASS' : 'RESULT FAIL');
  return notPassed.size === 0 ? 0 : 1;
}

/** 실패 이름을 중복 없이 이름순으로 돌려준다. */
async function runStep(step, { root, dir, deadline }) {
  const log = path.join(dir, `${step.name}.log`);
  const failures = new Set();
  for (const { args, env, report = log, parse = () => [] } of step.commands) {
    const { exitCode, timedOut } = await runCommand({ args, env, root, log, deadline });
    if (timedOut) {
      failures.add(TIMEOUT);
      break;
    }
    const found = readFailures(() => parse(fs.readFileSync(report, 'utf8'), root));
    if (exitCode !== 0 && found.length === 0) found.push(RUNNER_ERROR);
    for (const name of found) failures.add(name.replace(/\s+/g, ' '));
  }
  return [...failures].sort();
}

function readFailures(read) {
  try {
    return read();
  } catch {
    return [RUNNER_ERROR];
  }
}

/** 자식을 새 프로세스 그룹으로 띄우고 출력은 로그 파일에만 쓴다. 제한 시간이 지나면 그룹째 끝낸다. */
async function runCommand({ args, env, root, log, deadline }) {
  const remaining = deadline - performance.now();
  if (remaining <= 0) return { exitCode: null, timedOut: true };

  const output = fs.openSync(log, 'a');
  const child = spawn(process.execPath, args, {
    cwd: root,
    env: { ...process.env, ...env },
    stdio: ['ignore', output, output],
    detached: true,
  });
  fs.closeSync(output);

  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    killGroup(child);
  }, remaining);
  running.add(child);

  const exitCode = await new Promise((resolve) => {
    child.once('error', () => resolve(null));
    child.once('exit', resolve);
  });

  clearTimeout(timer);
  running.delete(child);
  return { exitCode, timedOut };
}

/** 자식은 다른 프로세스 그룹에 있어 Ctrl-C나 상위 프로세스의 종료 신호가 닿지 않으므로 모두 대신 끝낸다. */
function stopAll(_signal, number) {
  running.forEach(killGroup);
  process.exit(128 + number);
}

function killGroup(child) {
  try {
    process.kill(-child.pid, 'SIGKILL');
  } catch (error) {
    if (error.code !== 'ESRCH') throw error;
  }
}

/** .gate/last가 이 실행을 가리키게 한다. rename 한 번으로 바꿔, 동시에 끝난 실행이 있어도 링크가 비지 않는다. */
function publishAsLast(dir) {
  const link = `${dir}.link`;
  fs.rmSync(link, { force: true });
  fs.symlinkSync(path.basename(dir), link);
  fs.renameSync(link, path.join(path.dirname(dir), 'last'));
}

/** 끝난 실행 폴더는 이 실행을 포함해 최근 3개만 남긴다. 다른 살아 있는 실행의 폴더는 세지도 지우지도 않는다. */
function pruneFinishedRuns(dir) {
  const gateDir = path.dirname(dir);
  fs.readdirSync(gateDir)
    .filter((name) => /^run-\d+$/.test(name))
    .filter((name) => name === path.basename(dir) || !isAlive(Number(name.slice('run-'.length))))
    .map((name) => path.join(gateDir, name))
    .map((run) => ({ run, time: fs.statSync(run, { throwIfNoEntry: false })?.mtimeMs ?? 0 }))
    .sort((a, b) => b.time - a.time)
    .slice(KEPT_RUNS)
    .forEach(({ run }) => fs.rmSync(run, { recursive: true, force: true, maxRetries: 3 }));
}

function isAlive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error.code === 'EPERM';
  }
}
