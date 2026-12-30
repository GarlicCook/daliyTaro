import { randomBytes } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { run } from './budget.mjs';

let dist;

const write = (file, size) => {
  const target = path.join(dist, file);
  mkdirSync(path.dirname(target), { recursive: true });
  // 압축해도 줄지 않는 내용이라야 gzip 예산의 크기를 정할 수 있다.
  writeFileSync(target, randomBytes(size));
};
const precache = (...urls) => {
  const list = urls.map((url) => `{url:"${url}",revision:null}`);
  writeFileSync(path.join(dist, 'sw.js'), `define(()=>{precacheAndRoute([${list}],{})});`);
};

beforeEach(() => {
  dist = mkdtempSync(path.join(os.tmpdir(), 'budget-'));
  // 바이트로 재는 예산은 상한에 꼭 맞춘 폴더
  for (let index = 0; index < 54; index++) write(`cards/${index}.avif`, 90_000);
  write('cards/54.avif', 40_000);
  write('assets/body.woff2', 160_000);
  write('assets/title.woff2', 40_000);
  write('assets/index.js', 100_000);
  write('assets/major.json', 100_000);
  write('assets/cups.json', 29_000);
  write('listed.bin', 6_000_000);
  write('not-listed.bin', 1_000_000);
  precache('listed.bin');
});

afterEach(() => {
  rmSync(dist, { recursive: true });
});

function check() {
  const lines = [];
  const exitCode = run(['--dist', dist], { write: (line) => lines.push(line) });
  return { exitCode, lines };
}

test('상한까지는 통과하고 아무것도 출력하지 않는다', () => {
  expect(check()).toEqual({ exitCode: 0, lines: [] });
});

test.each([
  ['precache 합계', () => precache('listed.bin', 'cards/54.avif'), 'precache bytes'],
  ['카드 그림 합계', () => write('cards/55.avif', 1), 'cards bytes'],
  [
    '카드 그림 한 장',
    () => {
      write('cards/7.avif', 90_001);
      write('cards/8.avif', 89_000);
    },
    'cards/7.avif bytes',
  ],
  ['JS 합계(파일마다는 상한 아래)', () => write('workbox.js', 12_000), 'js gzip'],
  ['해석 합계', () => write('assets/cups.json', 31_000), 'content gzip'],
  ['글꼴 합계', () => write('assets/title.woff2', 40_001), 'fonts bytes'],
])('%s가 상한을 넘으면 그 이름을 적고 실패한다', (_name, exceed, line) => {
  exceed();
  expect(check()).toEqual({ exitCode: 1, lines: [line] });
});

test('빌드 결과가 없는 폴더는 통과하지 않는다', () => {
  rmSync(dist, { recursive: true });
  mkdirSync(dist);
  expect(check()).toEqual({
    exitCode: 1,
    lines: ['precache missing', 'cards missing', 'js missing', 'content missing', 'fonts missing'],
  });
});
