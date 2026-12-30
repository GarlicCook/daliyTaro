import { act, cleanup, render } from '@testing-library/react';
import { afterEach, expect, test } from 'vitest';
import { seededRandom } from '../domain/fixtures.ts';
import { fakeArea, threeCardReading } from '../storage/fixtures.ts';
import { STORE_KEY } from '../storage/schema.ts';
import { createStore, type Store } from '../storage/store.ts';
import { useStore } from './useStore.ts';

afterEach(cleanup);

function ReadingIds({ store }: { store: Store }) {
  const { mode, readings } = useStore(store);
  return `${mode}: ${readings.map(({ id }) => id).join(', ')}`;
}

function setUp() {
  const area = fakeArea();
  const openTab = (seed: number) =>
    createStore({
      area: () => area,
      clock: { now: () => new Date('2026-12-25T12:00:00+09:00') },
      random: seededRandom(seed),
    });
  return { store: openTab(1), other: openTab(2) };
}

test('저장소를 바꾸면 화면에 반영된다', () => {
  const { store } = setUp();
  const { container } = render(<ReadingIds store={store} />);
  expect(container.textContent).toBe('normal: ');

  act(() => void store.addReading(threeCardReading('mine')));
  expect(container.textContent).toBe('normal: mine');
  act(() => void store.deleteReading('mine'));
  expect(container.textContent).toBe('normal: ');
});

test('다른 탭의 변경이 화면에 반영된다', () => {
  const { store, other } = setUp();
  const { container } = render(<ReadingIds store={store} />);

  other.addReading(threeCardReading('theirs'));
  expect(container.textContent).toBe('normal: ');
  act(() => void window.dispatchEvent(new StorageEvent('storage', { key: STORE_KEY })));
  expect(container.textContent).toBe('normal: theirs');
});

test('화면을 그리기 전에 다른 탭이 바꾼 것도 첫 화면에 반영된다', () => {
  const { store, other } = setUp();
  other.addReading(threeCardReading('theirs'));
  const { container } = render(<ReadingIds store={store} />);
  expect(container.textContent).toBe('normal: theirs');
});
