import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, test } from 'vitest';
import { blockedArea, type FakeArea, fakeArea, threeCardReading } from '../../storage/fixtures.ts';
import { BACKUP_PREFIX, STORE_KEY, type StorageArea } from '../../storage/schema.ts';
import { createStore, type StoreOptions } from '../../storage/store.ts';
import { StorageNotice } from './StorageNotice.tsx';

afterEach(cleanup);

const show = (area: () => StorageArea, options?: StoreOptions) =>
  render(<StorageNotice store={createStore({ area, ...options })} />);
const areaWith = (document: object) => fakeArea({ [STORE_KEY]: JSON.stringify(document) });
const corrupt = (): FakeArea => fakeArea({ [STORE_KEY]: '{' });

test('문제없이 열었으면 아무것도 보여 주지 않는다', () => {
  const area = fakeArea();
  expect(show(() => area).container.textContent).toBe('');
});

test.each([
  ['파손된 문서를 보관하고 새로 시작함', corrupt(), '새로 시작했어요'],
  [
    '잘못된 기록만 뺌',
    areaWith({
      schemaVersion: 1,
      dailyDraws: [],
      readings: [{ ...threeCardReading('bad'), cards: [] }, threeCardReading('good')],
    }),
    '읽을 수 없는 기록만 빼고 열었어요',
  ],
])('%s: 저장은 되므로 알리기만 한다', (_name, area, message) => {
  show(() => area);
  expect(screen.getByRole('status').textContent).toContain(message);
  expect(screen.queryByRole('button')).toBeNull();
});

test('저장소에 접근할 수 없으면 창을 닫을 때 기록이 사라진다고 알린다', () => {
  show(blockedArea);
  expect(screen.getByRole('alert').textContent).toContain('창을 닫으면 기록이 사라져요');
});

test('더 새로운 버전의 문서면 업데이트를 권한다', () => {
  const area = areaWith({ schemaVersion: 99 });
  show(() => area);
  expect(screen.getByRole('alert').textContent).toContain('앱을 업데이트해 주세요');
});

test('옛 문서를 바꾸지 못했으면 원본을 그대로 두었다고 알린다', () => {
  const area = areaWith({ schemaVersion: 1, dailyDraws: [], readings: [] });
  const broken = () => {
    throw new Error('바꾸지 못함');
  };
  show(() => area, { migrations: [broken, broken] });
  expect(screen.getByRole('alert').textContent).toContain('예전 기록을 새 형식으로 바꾸지 못해서');
});

test('지울 백업이 있을 때만 지우는 버튼을 보여 준다', () => {
  const area = corrupt();
  area.quota = 1;
  show(() => area);
  expect(screen.getByRole('alert').textContent).toContain('원본을 그대로 두었어요');
  expect(screen.queryByRole('button')).toBeNull();
  cleanup();

  const full = corrupt();
  for (const day of [20, 21, 22]) {
    full.setItem(`${BACKUP_PREFIX}2026-12-${day}T03:00:00.000Z`, `원본 ${day}`);
  }
  show(() => full);
  // 확인하고 지우는 흐름은 <dialog>가 있는 e2e/daily.spec.ts가 본다.
  expect(screen.getByRole('button', { name: '가장 오래된 백업을 지우고 계속' })).toBeTruthy();
});
