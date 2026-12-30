import { act, cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, test } from 'vitest';
import {
  blockedArea,
  type FakeArea,
  fakeArea,
  threeCardReading,
  threeCardReadings,
} from '../../storage/fixtures.ts';
import { STORE_KEY, type StorageArea } from '../../storage/schema.ts';
import { createStore } from '../../storage/store.ts';
import { UnsavedNotice } from './UnsavedNotice.tsx';

afterEach(cleanup);

/** 새 기록 하나를 저장하려 한 뒤의 화면 */
function showNew(area: () => StorageArea) {
  const store = createStore({ area });
  store.addReading(threeCardReading('new'));
  const show = () =>
    render(
      <>
        <h1 tabIndex={-1}>제목</h1>
        <UnsavedNotice store={store} readingId="new" />
      </>,
    );
  show();
  return { store, show };
}

const fullArea = () => {
  const readings = threeCardReadings(2000);
  readings[1999]!.dateKey = '2024-03-01';
  return fakeArea({
    [STORE_KEY]: JSON.stringify({ schemaVersion: 1, dailyDraws: [], readings }),
  });
};
const idsIn = (area: FakeArea): string[] =>
  JSON.parse(area.items.get(STORE_KEY)!).readings.map(({ id }: { id: string }) => id);
const press = (name: string) => userEvent.click(screen.getByRole('button', { name }));

test('저장한 결과에는 아무것도 붙이지 않는다', () => {
  const area = fakeArea();
  showNew(() => area);
  expect(document.body.textContent).toBe('제목');
});

test('저장에 실패했거나 메모리에만 있으면 까닭에 맞게 알린다', () => {
  const area = fakeArea();
  area.quota = 1;
  showNew(() => area);
  expect(screen.getByRole('alert').textContent).toContain('이 기기에 저장하지 못했어요');
  cleanup();

  showNew(blockedArea);
  expect(screen.getByRole('status').textContent).toBe(
    '이 결과는 저장되지 않아요. 새로고침하거나 창을 닫으면 사라져요.',
  );
});

test('기록이 가득 찼으면 가장 오래된 기록을 알려 주고, 동의하면 그것과 바꾼다', async () => {
  const area = fullArea();
  showNew(() => area);
  expect(screen.getByRole('status').textContent).toContain(
    '가장 오래된 기록(2024년 3월 1일, 세 장 뽑기)을 지우고 저장할까요?',
  );
  expect(screen.getByText(/새로고침하거나 창을 닫을 때 사라져요/)).toBeTruthy();
  await press('지우고 저장');
  expect(document.body.textContent).toBe('제목');
  expect(document.activeElement).toBe(screen.getByRole('heading'));
  const ids = idsIn(area);
  expect([ids.length, ids[0], ids.at(-1)]).toEqual([2000, 'new', 'reading-1']);
});

test('오늘의 카드는 기록에 넣지 않아도 다시 볼 수 있으므로 사라진다고 하지 않는다', () => {
  const area = fullArea();
  const store = createStore({ area: () => area });
  const { readingId } = store.drawDaily('builtin');
  render(<UnsavedNotice store={store} readingId={readingId} />);
  expect(screen.getByRole('status').textContent).toContain('지우고 저장할까요?');
  expect(screen.queryByText(/사라져요/)).toBeNull();
});

test('동의하기 전에 가장 오래된 기록이 바뀌면 지우지 않고 바뀐 기록으로 다시 묻는다', async () => {
  const area = fullArea();
  const { store } = showNew(() => area);
  const otherTab = createStore({ area: () => area });
  otherTab.addReading(threeCardReading('from-other-tab'), 'reading-0');
  await press('지우고 저장');
  expect(screen.getByRole('status').textContent).toContain('2026년 12월 25일');
  expect(idsIn(area).at(-1)).toBe('reading-1');
  expect(store.getSnapshot().unsaved[0]!.status).toBe('full');
});

test('저장하지 않기로 하면 기록을 바꾸지 않고, 화면을 다시 열어도 묻지 않는다', async () => {
  const area = fullArea();
  const { store, show } = showNew(() => area);
  const before = area.items.get(STORE_KEY);
  await press('저장하지 않기');
  expect(document.body.textContent).toBe('제목');
  expect(document.activeElement).toBe(screen.getByRole('heading'));
  expect(area.items.get(STORE_KEY)).toBe(before);

  cleanup();
  show();
  expect(document.body.textContent).toBe('제목');
  act(() => void store.deleteReading('reading-5'));
  expect(document.body.textContent).toBe('제목');
});

test('가득 찼던 기록에 자리가 나면 지우겠다고 하지 않고, 누르면 아무것도 지우지 않고 저장한다', async () => {
  const area = fullArea();
  const { store } = showNew(() => area);
  act(() => void store.deleteReading('reading-1000'));
  expect(screen.getByRole('status').textContent).toBe(
    '이제 이 결과를 기록에 저장할 수 있어요.저장하지 않으면 이 결과는 새로고침하거나 창을 닫을 때 사라져요.저장',
  );
  await press('저장');
  expect(document.body.textContent).toBe('제목');
  expect(document.activeElement).toBe(screen.getByRole('heading'));
  const ids = idsIn(area);
  expect([ids.length, ids[0], ids.at(-1)]).toEqual([2000, 'new', 'reading-0']);
});

test('저장을 누르기 전에 다른 탭이 자리를 채웠으면 지우지 않고 다시 묻는다', async () => {
  const area = fullArea();
  const { store } = showNew(() => area);
  act(() => void store.deleteReading('reading-1000'));
  createStore({ area: () => area }).addReading(threeCardReading('from-other-tab'));
  await press('저장');
  expect(screen.getByRole('status').textContent).toContain('지우고 저장할까요?');
  expect(idsIn(area)).toHaveLength(2000);
  expect(idsIn(area)).not.toContain('new');
});

test('저장에 실패했으면 다시 저장할 수 있고, 또 실패하면 버튼이 그대로 남는다', async () => {
  const area = fakeArea();
  area.quota = 1;
  showNew(() => area);
  await press('다시 저장');
  expect(screen.getByRole('alert').textContent).toContain('이 기기에 저장하지 못했어요');
  expect(document.activeElement).toBe(screen.getByRole('button', { name: '다시 저장' }));

  area.quota = Infinity;
  await press('다시 저장');
  expect(document.body.textContent).toBe('제목');
  expect(document.activeElement).toBe(screen.getByRole('heading'));
  expect(idsIn(area)).toEqual(['new']);
});
