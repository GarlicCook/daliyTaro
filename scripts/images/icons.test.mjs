import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { FOLDER, run } from './icons.mjs';
import { ROOT } from './rules.mjs';

const SOURCE = 'assets/app-icon.svg';

let root;

beforeEach(() => {
  root = mkdtempSync(path.join(os.tmpdir(), 'icons-'));
  for (const each of [SOURCE, FOLDER]) {
    cpSync(path.join(ROOT, each), path.join(root, each), { recursive: true });
  }
});

afterEach(() => {
  rmSync(root, { recursive: true });
});

async function check() {
  const lines = [];
  const exitCode = await run(['--check'], { root, write: (line) => lines.push(line) });
  return { exitCode, lines };
}

test('원본을 고치면 모든 아이콘이 걸리고, 다시 만들면 통과한다', async () => {
  expect(await check()).toEqual({ exitCode: 0, lines: [] });

  // 해의 노란색만 조금 바꾼다.
  const file = path.join(root, SOURCE);
  writeFileSync(file, readFileSync(file, 'utf8').replace('#f0cb46', '#f0b046'));
  const names = ['icon-192', 'icon-512', 'maskable-512', 'apple-touch-icon', 'favicon'];
  const stale = names.map((name) => `${name}.png stale`);
  expect(await check()).toEqual({ exitCode: 1, lines: stale });

  expect(await run([], { root, write: () => {} })).toBe(0);
  expect(await check()).toEqual({ exitCode: 0, lines: [] });
});

test('없거나 그림이 아닌 아이콘은 이름을 적는다', async () => {
  rmSync(path.join(root, FOLDER, 'favicon.png'));
  writeFileSync(path.join(root, FOLDER, 'icon-192.png'), 'png');
  expect(await check()).toEqual({ exitCode: 1, lines: ['icon-192.png stale', 'favicon.png stale'] });
});

test('기기가 모서리를 깎는 두 아이콘에는 투명한 곳이 없다', async () => {
  for (const [name, size] of [
    ['maskable-512.png', 512],
    ['apple-touch-icon.png', 180],
  ]) {
    const image = sharp(path.join(root, FOLDER, name));
    expect(await image.metadata()).toMatchObject({ format: 'png', width: size, height: size });
    expect((await image.stats()).isOpaque).toBe(true);
  }
});
