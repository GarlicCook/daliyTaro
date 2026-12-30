import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import type { InterpretationProvider } from '../../interpretation/types.ts';
import { fakeArea, threeCardReading } from '../../storage/fixtures.ts';
import { createStore } from '../../storage/store.ts';
import { ReadingScreen } from './ReadingScreen.tsx';

// 기본 provider를 builtin이 아닌 것으로 바꾼 뒤의 앱
vi.mock('../../interpretation/registry.ts', () => {
  const fake = (id: string): InterpretationProvider => ({
    id,
    interpret: async ({ cards }) => ({
      providerId: id,
      summary: `${id}의 풀이`,
      cards: cards.map((card) => ({
        ...card,
        positionText: '자리',
        general: '전반',
        topics: { love: '연애', work: '일', money: '금전' },
      })),
    }),
  });
  const providers = [fake('new-default'), fake('builtin')];
  return {
    DEFAULT_PROVIDER_ID: 'new-default',
    getProvider: (id: string) => providers.find((provider) => provider.id === id),
  };
});

afterEach(cleanup);

function open(providerId: string) {
  const area = fakeArea();
  const store = createStore({ area: () => area });
  store.addReading({ ...threeCardReading('mine'), providerId });
  render(<ReadingScreen store={store} id="mine" />);
  return store;
}

test('기본 provider가 바뀌어도 기록에 적힌 provider로 연다', async () => {
  open('builtin');
  expect(await screen.findByText('builtin의 풀이')).toBeTruthy();
  expect(screen.queryByText('new-default의 풀이')).toBeNull();
  expect(screen.getByText('2026년 12월 25일')).toBeTruthy();
});

test('기록의 provider를 모르면 카드와 안내를 보여 준다', () => {
  open('remote-ai');
  expect(screen.getByText(/이 기록의 풀이를 불러올 수 없어요/)).toBeTruthy();
  expect(screen.getAllByRole('img')).toHaveLength(3);
});

test('보고 있던 기록이 지워지면 안내와 기록 화면 링크로 바뀐다', async () => {
  const store = open('builtin');
  await screen.findByText('builtin의 풀이');
  act(() => void store.deleteReading('mine'));
  expect(screen.getByText(/이 기록을 찾을 수 없어요/)).toBeTruthy();
  expect(screen.getByRole('link', { name: '기록으로 가기' }).getAttribute('href')).toBe('/history');
});
