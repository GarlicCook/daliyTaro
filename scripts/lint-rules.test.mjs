import path from 'node:path';
import { ESLint } from 'eslint';
import { describe, expect, test } from 'vitest';

const root = path.resolve(import.meta.dirname, '..');
const eslint = new ESLint({ cwd: root });

/** filePath에 code가 있다고 보고 검사해, 걸린 규칙 이름을 돌려준다. */
async function lint(filePath, code) {
  const [result] = await eslint.lintText(`${code}\n`, { filePath: path.join(root, filePath) });
  return result.messages.map(({ ruleId, message }) => ruleId ?? message);
}

const IMPORTS = 'no-restricted-imports';
const SYNTAX = 'no-restricted-syntax';
const GLOBALS = 'no-restricted-globals';
const PROPERTIES = 'no-restricted-properties';

describe('규칙 1: 규칙과 저장 계층은 React와 화면 코드를 import하지 못한다', () => {
  test.each([
    ['src/domain/a.ts', "import { useState } from 'react';\nexport const a = useState;", IMPORTS],
    ['src/domain/a.ts', "export type { ReactNode } from 'react';", IMPORTS],
    ['src/storage/a.ts', "export { useStore } from '../ui/useStore.ts';", IMPORTS],
    ['src/interpretation/a.ts', "export * from '../features/daily/DailyScreen.tsx';", IMPORTS],
    ['src/content/deep/a.ts', "export * from '../../ui/titles.ts';", IMPORTS],
    ['src/content/a.ts', "export const load = () => import('../ui/titles.ts');", SYNTAX],
    ['src/domain/clock.ts', "export const load = () => import('react');", SYNTAX],
  ])('%s: %s', async (file, code, rule) => {
    expect(await lint(file, code)).toEqual([rule]);
  });

  test.each([
    ['src/storage/a.ts', "export { cards } from '../domain/cards.ts';"],
    ['src/interpretation/a.ts', "export { loadContent } from '../content/load.ts';"],
    ['src/ui/useStore.ts', "export { useSyncExternalStore } from 'react';"],
    ['src/features/daily/a.tsx', "export { Card } from '../../ui/components/Card.tsx';"],
  ])('허용 %s: %s', async (file, code) => {
    expect(await lint(file, code)).toEqual([]);
  });
});

describe('규칙 2: 난수와 현재 시각은 정해진 파일에서만 읽는다', () => {
  test.each([
    ['src/ui/a.ts', 'export const a = Math.random();', PROPERTIES],
    ['src/domain/random.ts', 'export const a = Math.random();', PROPERTIES],
    ['src/domain/clock.ts', 'export const a = Math.random();', PROPERTIES],
    ['scripts/a.mjs', 'export const a = Math.random();', PROPERTIES],
    ['src/domain/daily.ts', 'export const a = Date.now();', PROPERTIES],
    ['src/features/daily/a.ts', 'export const a = Date.now;', PROPERTIES],
    ['src/domain/daily.ts', 'export const a = new Date();', SYNTAX],
    ['src/ui/a.ts', 'export const a = new Date();', SYNTAX],
    ['src/features/spread/a.ts', 'export const a = new Date();', SYNTAX],
    ['src/domain/deck.ts', 'export const a = crypto.getRandomValues(new Uint32Array(1));', GLOBALS],
    ['src/storage/a.ts', 'export const a = globalThis.crypto.randomUUID();', GLOBALS],
  ])('%s: %s', async (file, code, rule) => {
    expect(await lint(file, code)).toEqual([rule]);
  });

  test.each([
    ['src/domain/clock.ts', 'export const a = Date.now();'],
    ['src/domain/clock.ts', 'export const a = new Date();'],
    ['src/domain/daily.ts', 'export const a = new Date(0);'],
    ['src/domain/random.ts', 'export const a = crypto.getRandomValues(new Uint32Array(1));'],
  ])('허용 %s: %s', async (file, code) => {
    expect(await lint(file, code)).toEqual([]);
  });
});

describe('규칙 3: 브라우저 저장소는 src/storage/에서만 쓴다', () => {
  test.each([
    ['src/ui/a.ts', "export const a = localStorage.getItem('a');", GLOBALS],
    ['src/features/spread/a.ts', "export const a = sessionStorage.getItem('a');", GLOBALS],
    ['src/domain/random.ts', "export const a = window.localStorage.getItem('a');", GLOBALS],
  ])('%s: %s', async (file, code, rule) => {
    expect(await lint(file, code)).toEqual([rule]);
  });

  test.each([
    ['src/storage/store.ts', "export const a = localStorage.getItem('a');"],
    ['src/storage/draft.ts', "export const a = window.sessionStorage.getItem('a');"],
  ])('허용 %s: %s', async (file, code) => {
    expect(await lint(file, code)).toEqual([]);
  });
});

describe('규칙 4: 도감이 아닌 기능은 src/content를 직접 import하지 못한다', () => {
  test.each([
    ['src/features/daily/a.ts', "export * from '../../content/load.ts';", IMPORTS],
    ['src/features/spread/a.ts', "export * from '../../content/load.ts';", IMPORTS],
    ['src/features/reading/deep/a.ts', "export * from '../../../content/load.ts';", IMPORTS],
    ['src/features/reading/a.ts', "export const a = () => import('../../content/load.ts');", SYNTAX],
  ])('%s: %s', async (file, code, rule) => {
    expect(await lint(file, code)).toEqual([rule]);
  });

  test.each([
    ['src/features/encyclopedia/a.ts', "export { loadContent } from '../../content/load.ts';"],
    ['src/features/daily/a.ts', "export { getProvider } from '../../interpretation/registry.ts';"],
  ])('허용 %s: %s', async (file, code) => {
    expect(await lint(file, code)).toEqual([]);
  });
});
