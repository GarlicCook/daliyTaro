import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { getCard } from '../../domain/cards.ts';
import { decideDaily } from '../../domain/daily.ts';
import { seededRandom } from '../../domain/fixtures.ts';
import type { InterpretationProvider } from '../../interpretation/types.ts';
import { type FakeArea, fakeArea } from '../../storage/fixtures.ts';
import { createStore, type Store } from '../../storage/store.ts';
import { DailyScreen } from './DailyScreen.tsx';

vi.mock('../../interpretation/registry.ts', () => {
  const provider: InterpretationProvider = {
    id: 'builtin',
    interpret: async ({ cards }) => ({
      providerId: 'builtin',
      summary: null,
      cards: cards.map((card) => ({
        ...card,
        positionText: null,
        general: '전반 글',
        topics: { love: '연애 글', work: '일 글', money: '금전 글' },
      })),
    }),
  };
  return { DEFAULT_PROVIDER_ID: 'builtin', getProvider: () => provider };
});

let area: FakeArea;
let seed: number;

const setTime = (time: string) => vi.setSystemTime(new Date(`${time}+09:00`));
/** 같은 area를 쓰므로 두 번 부르면 두 탭이 된다. 탭마다 다른 카드가 나올 난수를 쓴다. */
const openTab = () => createStore({ area: () => area, random: seededRandom(++seed) });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] });
  setTime('2026-12-25T23:59:50');
  area = fakeArea();
  seed = 0;
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

const button = (name: string) => screen.getByRole('button', { name });
const press = (name: string) => act(async () => void fireEvent.click(button(name)));
const wait = (ms: number) => act(async () => void vi.advanceTimersByTime(ms));
const dateChanged = () => screen.queryByText('날짜가 바뀌었어요.');

/** 저장된 그 날짜의 카드가 화면에 있는지 본다. */
function expectCardOf(store: Store, dateKey: string) {
  const { cardId, reversed } = decideDaily(dateKey, store.getSnapshot().dailyDraws)!.card;
  const { nameKo } = getCard(cardId)!;
  expect(screen.getByRole('img').getAttribute('alt')).toBe(reversed ? `${nameKo}, 역방향` : nameKo);
  const orientation = reversed ? '역방향' : '정방향';
  expect(screen.getByText(`뽑은 카드는 ${nameKo}, ${orientation}이에요.`)).toBeTruthy();
}

test('뽑으면 풀이가 나오고, 버튼은 사라지며 초점이 제목으로 간다', async () => {
  const store = openTab();
  render(<DailyScreen store={store} />);
  expect(screen.getByText(/‘홈 화면에 추가’/)).toBeTruthy();
  button('카드 뽑기').focus();
  await press('카드 뽑기');

  expectCardOf(store, '2026-12-25');
  for (const text of ['전반 글', '연애 글', '일 글', '금전 글', '2026년 12월 25일']) {
    expect(screen.getByText(text)).toBeTruthy();
  }
  expect(screen.queryByRole('button')).toBeNull();
  expect(screen.queryByText(/‘홈 화면에 추가’/)).toBeNull();
  expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1 }));
  expect(store.getSnapshot().readings).toHaveLength(1);
});

test('방금 뽑은 카드에만 뒤집을 뒷면이 있다', async () => {
  const store = openTab();
  render(<DailyScreen store={store} />);
  await press('카드 뽑기');
  expect(screen.getAllByRole('presentation')).toHaveLength(1);

  cleanup();
  await act(async () => void render(<DailyScreen store={store} />));
  expectCardOf(store, '2026-12-25');
  expect(screen.queryByRole('presentation')).toBeNull();
});

test('자정이 지났고 새 날짜의 카드가 없으면, 누르기 전까지 카드를 두고 새로 뽑게 한다', async () => {
  const store = openTab();
  render(<DailyScreen store={store} />);
  await press('카드 뽑기');
  await wait(9_999);
  expect(dateChanged()).toBeNull();

  await wait(51);
  expect(dateChanged()).toBeTruthy();
  expect(screen.queryByRole('button', { name: '오늘의 카드 보기' })).toBeNull();
  await wait(600_000);
  expectCardOf(store, '2026-12-25');
  expect(store.getSnapshot().dailyDraws).toHaveLength(1);

  await press('새 카드 뽑기');
  expectCardOf(store, '2026-12-26');
  expect(screen.getByText('2026년 12월 26일')).toBeTruthy();
  expect(dateChanged()).toBeNull();
  expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1 }));
});

test('자정이 지났고 새 날짜의 카드를 이미 뽑았으면, 누른 뒤에만 그 카드를 보여 준다', async () => {
  const store = openTab();
  render(<DailyScreen store={store} />);
  await press('카드 뽑기');
  await wait(20_000);
  const otherTab = openTab();
  otherTab.drawDaily('builtin');
  act(() => void window.dispatchEvent(new Event('storage')));

  expect(dateChanged()).toBeTruthy();
  expect(screen.queryByRole('button', { name: '새 카드 뽑기' })).toBeNull();
  expectCardOf(store, '2026-12-25');

  await press('오늘의 카드 보기');
  expectCardOf(otherTab, '2026-12-26');
  expect(screen.queryByRole('presentation')).toBeNull();
  expect(dateChanged()).toBeNull();
  expect(store.getSnapshot().dailyDraws).toHaveLength(2);
});

test('뽑기 전에 자정이 지나면 날짜만 바뀌고, 뽑은 카드는 누른 날의 것이다', async () => {
  const store = openTab();
  render(<DailyScreen store={store} />);
  await wait(20_000);
  expect(screen.getByText('2026년 12월 26일')).toBeTruthy();
  expect(dateChanged()).toBeNull();
  await press('카드 뽑기');
  expectCardOf(store, '2026-12-26');
});

test('다른 탭이 먼저 뽑아도 화면은 그대로이고, 누르면 그 카드가 나온다', async () => {
  const store = openTab();
  render(<DailyScreen store={store} />);
  const otherTab = openTab();
  otherTab.drawDaily('builtin');
  act(() => void window.dispatchEvent(new Event('storage')));
  await press('카드 뽑기');
  expectCardOf(otherTab, '2026-12-25');
  expect(store.getSnapshot().readings).toHaveLength(1);
});

test('시계가 갑자기 바뀌면 1분 안에 알아차린다', async () => {
  setTime('2026-12-25T12:00:00');
  render(<DailyScreen store={openTab()} />);
  await press('카드 뽑기');
  await wait(60_000);
  setTime('2026-12-28T12:00:00');
  await wait(59_000);
  expect(dateChanged()).toBeNull();
  await wait(1_000);
  expect(dateChanged()).toBeTruthy();
});

test('가려진 동안에는 쉬고, 돌아오면 곧바로 날짜를 다시 본다', async () => {
  const visibility = vi.spyOn(document, 'visibilityState', 'get');
  const setVisibility = (state: DocumentVisibilityState) => {
    visibility.mockReturnValue(state);
    act(() => void document.dispatchEvent(new Event('visibilitychange')));
  };
  render(<DailyScreen store={openTab()} />);
  await press('카드 뽑기');
  setVisibility('hidden');
  expect(vi.getTimerCount()).toBe(0);
  await wait(3_600_000);
  expect(dateChanged()).toBeNull();
  setVisibility('visible');
  expect(dateChanged()).toBeTruthy();
});

test.each(['pageshow', 'focus'])('%s 때 날짜를 다시 본다', async (event) => {
  render(<DailyScreen store={openTab()} />);
  await press('카드 뽑기');
  setTime('2026-12-26T08:00:00');
  expect(dateChanged()).toBeNull();
  act(() => void window.dispatchEvent(new Event(event)));
  expect(dateChanged()).toBeTruthy();
});

test('화면을 떠나면 날짜를 더 보지 않는다', () => {
  const { unmount } = render(<DailyScreen store={openTab()} />);
  expect(vi.getTimerCount()).toBe(1);
  unmount();
  expect(vi.getTimerCount()).toBe(0);
});
