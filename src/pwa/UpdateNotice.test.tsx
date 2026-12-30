import { act, cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, test, vi } from 'vitest';
import {
  blockedArea,
  fakeArea,
  threeCardReading,
  threeCardReadings,
} from '../storage/fixtures.ts';
import { STORE_KEY, type StorageArea } from '../storage/schema.ts';
import { createStore, type Store } from '../storage/store.ts';
import type { Pwa, PwaState } from './register.ts';
import { UpdateNotice } from './UpdateNotice.tsx';

afterEach(cleanup);

const storeWith = (area: () => StorageArea) => createStore({ area });
const fullArea = () => {
  const document = { schemaVersion: 1, dailyDraws: [], readings: threeCardReadings(2000) };
  return fakeArea({ [STORE_KEY]: JSON.stringify(document) });
};

function show(state: PwaState, store: Store = storeWith(() => fakeArea())) {
  const listeners = new Set<() => void>();
  const pwa = {
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    getSnapshot: () => state,
    update: vi.fn(),
  } satisfies Pwa;
  render(<UpdateNotice pwa={pwa} store={store} />);
  return {
    pwa,
    change: (next: PwaState) =>
      act(() => {
        state = next;
        listeners.forEach((listener) => listener());
      }),
  };
}

test('새 버전이 기다릴 때만 업데이트를 권하고, 다른 창이 먼저 바꾸면 새로고침으로 바뀐다', async () => {
  const { pwa, change } = show('none');
  expect(document.body.textContent).toBe('');
  change('ready');
  expect(document.body.textContent).toBe('');

  change('waiting');
  expect(screen.getByRole('status').textContent).toContain('새 버전이 있어요.');
  await userEvent.click(screen.getByRole('button', { name: '업데이트' }));
  expect(pwa.update).toHaveBeenCalledTimes(1);

  change('replaced');
  expect(screen.getByRole('status').textContent).toContain('다른 창에서 업데이트했어요.');
  expect(screen.getByRole('button').textContent).toBe('새로고침');
});

const withReading = (area: () => StorageArea) => {
  const store = storeWith(area);
  store.addReading(threeCardReading('new'));
  return store;
};
const withDailyDraw = (area: () => StorageArea) => {
  const store = storeWith(area);
  store.drawDaily('builtin');
  return store;
};
const [saving, failing, full] = [fakeArea(), fakeArea(), fullArea()];
failing.quota = 1;

test.each([
  ['저장한 결과', withReading(() => saving), false],
  ['저장에 실패한 결과', withReading(() => failing), true],
  ['저장소가 막혀 메모리에만 있는 오늘의 카드', withDailyDraw(blockedArea), true],
  ['기록이 가득 차서 넣지 못한 세 장', withReading(() => full), true],
  // 기록에는 없어도 오늘 뽑은 카드는 따로 저장되어 다시 볼 수 있다.
  ['기록이 가득 차서 넣지 못한 오늘의 카드', withDailyDraw(() => full), false],
])('%s: 새로고침하면 사라질 때만 그렇다고 알린다', (_name, store, isLost) => {
  for (const [state, action] of [
    ['waiting', '업데이트'],
    ['replaced', '새로고침'],
  ] as const) {
    show(state, store);
    const warning = screen.queryByText(`${action}하면 저장되지 않은 결과가 사라져요.`);
    expect([state, warning !== null]).toEqual([state, isLost]);
    cleanup();
  }
});
