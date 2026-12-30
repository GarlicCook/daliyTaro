import { appendFileSync, cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { ROOT } from '../images/rules.mjs';
import { run as check } from './check.mjs';
import { COVERAGE, FOLDER, outputPath } from './rules.mjs';
import { run as subset } from './subset.mjs';

let root;

beforeEach(() => {
  root = mkdtempSync(path.join(os.tmpdir(), 'fonts-check-'));
  for (const folder of ['src', 'content']) {
    cpSync(path.join(ROOT, folder), path.join(root, folder), { recursive: true });
  }
});

afterEach(() => {
  rmSync(root, { recursive: true });
});

const inRoot = (file) => path.join(root, file);

function runCheck() {
  const lines = [];
  const exitCode = check([], { root, write: (line) => lines.push(line) });
  return { exitCode, lines };
}

/** 제목 하나를 더한다. */
function addTitle(text) {
  const file = inRoot('src/ui/titles.ts');
  const source = readFileSync(file, 'utf8');
  writeFileSync(file, source.replace('export const TITLES = {', `$&\n  added: '${text}',`));
}

const PASSED = { exitCode: 0, lines: [] };
const failedWith = (...lines) => ({ exitCode: 1, lines });

test('저장소의 글꼴은 통과하고 아무것도 출력하지 않는다', () => {
  expect(runCheck()).toEqual(PASSED);
});

test('제목에 없는 글자를 넣으면 실패하고, 서브셋을 다시 만들면 통과한다', async () => {
  // 본문 글꼴에는 늘 있는 글자라 제목 글꼴만 걸린다.
  addTitle('꿩');
  expect(runCheck()).toEqual(failedWith('song-myung.woff2 missing-characters'));

  expect(await subset({ root, write: () => {} })).toBe(0);
  expect(runCheck()).toEqual(PASSED);
});

test('해석과 화면 문구에 없는 글자를 넣으면 실패한다. 주석과 시험은 보지 않는다', () => {
  // KS X 1001의 2,350자 밖에 있는 글자
  writeFileSync(inRoot('src/ui/ignored.ts'), '// 뷁\n');
  writeFileSync(inRoot('src/ui/ignored.test.ts'), "export const a = '뷁';\n");
  writeFileSync(inRoot('content/ko/keywords.json'), '["뷁"]');
  expect(runCheck()).toEqual(PASSED);

  const added = [
    ['src/ui/added.tsx', 'export const a = <p title="a">뷁</p>;\n'],
    ['src/ui/added.ts', 'export const a = (b: number) => `${b}뷁`;\n'],
    ['content/ko/added.json', '{ "general": "뷁'],
  ];
  for (const [file, text] of added) {
    writeFileSync(inRoot(file), text);
    expect([file, runCheck()]).toEqual([file, failedWith('gowun-dodum.woff2 missing-characters')]);
    rmSync(inRoot(file));
  }
});

test('원본 글꼴에 없는 글자는 알리고 파일을 바꾸지 않는다', async () => {
  addTitle('→');
  const before = readFileSync(inRoot(COVERAGE), 'utf8');
  const warnings = [];
  expect(await subset({ root, write: () => {}, warn: (line) => warnings.push(line) })).toBe(1);
  expect(warnings.join()).toContain('→');
  expect(readFileSync(inRoot(COVERAGE), 'utf8')).toBe(before);
});

test('글꼴 파일이 바뀌거나 없거나 합계가 크면 실패한다', () => {
  appendFileSync(inRoot(outputPath('gowun-dodum')), Buffer.alloc(200_000));
  rmSync(inRoot(outputPath('song-myung')));
  expect(runCheck()).toEqual(
    failedWith('gowun-dodum.woff2 sha256', 'song-myung.woff2 sha256', `${FOLDER} bytes`),
  );
});
