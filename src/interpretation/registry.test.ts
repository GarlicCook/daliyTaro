import { expect, test } from 'vitest';
import { builtin } from './builtin.ts';
import { DEFAULT_PROVIDER_ID, getProvider } from './registry.ts';

// 기본값이 바뀌어도 이 두 시험은 그대로 통과해야 한다. 화면이 기록의 id를 쓰는지는 ReadingScreen.test.tsx가 본다.
test('builtin으로 만든 기록은 언제나 builtin으로 연다', () => {
  expect(getProvider('builtin')).toBe(builtin);
});

test('새 리딩의 기본 provider는 등록되어 있다', () => {
  expect(getProvider(DEFAULT_PROVIDER_ID)?.id).toBe(DEFAULT_PROVIDER_ID);
});

test('모르는 id면 undefined', () => {
  expect(getProvider('remote-ai')).toBeUndefined();
  expect(getProvider('')).toBeUndefined();
});
