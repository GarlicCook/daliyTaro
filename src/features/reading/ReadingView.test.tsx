import { act, cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, test, vi } from 'vitest';
import { type DrawnCard, TOPICS } from '../../domain/reading.ts';
import {
  type Interpretation,
  type InterpretationProvider,
  type InterpretationRequest,
  ReloadRequiredError,
} from '../../interpretation/types.ts';
import { ReadingView } from './ReadingView.tsx';

afterEach(cleanup);

const DAILY: InterpretationRequest = {
  kind: 'daily',
  question: null,
  cards: [{ cardId: 'major-00', reversed: true, position: null }],
};
const THREE: InterpretationRequest = {
  kind: 'three-card',
  question: '이직해도 될까요?',
  cards: [
    { cardId: 'major-10', reversed: false, position: 'past' },
    { cardId: 'cups-08', reversed: true, position: 'present' },
    { cardId: 'swords-10', reversed: false, position: 'future' },
  ],
};

const textOf = ({ cardId }: DrawnCard, slot: string) => `${cardId}의 ${slot}`;

function interpretationOf(
  { cards }: InterpretationRequest,
  summary: string | null = null,
): Interpretation {
  return {
    providerId: 'fake',
    summary,
    cards: cards.map((card) => ({
      ...card,
      positionText: card.position && textOf(card, card.position),
      general: textOf(card, 'general'),
      topics: {
        love: textOf(card, 'love'),
        work: textOf(card, 'work'),
        money: textOf(card, 'money'),
      },
    })),
  };
}

const providerOf = (interpret: InterpretationProvider['interpret']) => {
  const mock = vi.fn(interpret);
  return { id: 'fake', interpret: mock } satisfies InterpretationProvider;
};
const instant = (summary?: string) =>
  providerOf(async (request) => interpretationOf(request, summary));

/** 응답을 시험이 정하는 때에 주는 provider */
function delayed() {
  let answer!: (interpretation: Interpretation) => void;
  const provider = providerOf(() => new Promise((resolve) => (answer = resolve)));
  return { provider, answer: (value: Interpretation) => act(async () => answer(value)) };
}

/** 문서에 나온 순서대로 이 글들이 있는지 본다. */
function expectInOrder(element: HTMLElement, texts: string[]) {
  const places = texts.map((text) => element.textContent.indexOf(text));
  expect(places).not.toContain(-1);
  expect(places).toEqual(places.toSorted((a, b) => a - b));
}

test('오늘의 카드는 전반, 연애, 일, 금전을 이 순서로 모두 보여 준다', async () => {
  render(<ReadingView reading={DAILY} provider={instant()} />);
  const card = DAILY.cards[0]!;
  await screen.findByText(textOf(card, 'general'));
  expectInOrder(
    screen.getByRole('article'),
    ['general', ...TOPICS].map((slot) => textOf(card, slot)),
  );
  expect(screen.queryByRole('radiogroup')).toBeNull();
});

test('3카드는 카드마다 자리, 전반, 고른 주제를 보여 주고 주제를 바꾸면 세 장이 함께 바뀐다', async () => {
  render(<ReadingView reading={THREE} provider={instant()} />);
  expect(screen.getByText('이직해도 될까요?')).toBeTruthy();
  const topics = await screen.findByRole('radiogroup', { name: '주제' });

  const expectTopic = (shown: string) => {
    const articles = screen.getAllByRole('article');
    expect(articles).toHaveLength(3);
    THREE.cards.forEach((card, index) => {
      expectInOrder(
        articles[index]!,
        [card.position!, 'general', shown].map((slot) => textOf(card, slot)),
      );
      for (const topic of TOPICS.filter((each) => each !== shown)) {
        expect(articles[index]!.textContent).not.toContain(textOf(card, topic));
      }
    });
  };
  expectTopic('love');
  await userEvent.click(within(topics).getByRole('radio', { name: '금전' }));
  expectTopic('money');
  await userEvent.keyboard('{ArrowLeft}');
  expectTopic('work');
});

test('저장된 카드의 순서와 상관없이 과거, 현재, 미래 순서로 보여 준다', async () => {
  const provider = instant();
  render(<ReadingView reading={{ ...THREE, cards: THREE.cards.toReversed() }} provider={provider} />);
  await screen.findByRole('radiogroup');
  expect(screen.getAllByRole('heading', { level: 2 }).map((title) => title.textContent)).toEqual([
    '과거',
    '현재',
    '미래',
  ]);
  expectInOrder(document.body, THREE.cards.map((card) => textOf(card, card.position!)));
});

test('역방향은 그림의 이름과 이름판 글자에 모두 적는다', async () => {
  render(<ReadingView reading={THREE} provider={instant()} />);
  await screen.findByRole('radiogroup');
  const [past, present] = screen.getAllByRole('article');
  expect(within(present!).getByRole('img', { name: '컵 8, 역방향' })).toBeTruthy();
  expect(within(present!).getByText('역방향')).toBeTruthy();
  expect(within(past!).getByRole('img', { name: '운명의 수레바퀴' })).toBeTruthy();
  expect(within(past!).getByText('정방향')).toBeTruthy();
});

test.each([
  ['오늘의 카드', DAILY],
  ['3카드', THREE],
])('%s: 늦게 오는 풀이를 기다리는 동안 카드와 안내를 보여 준다', async (_name, reading) => {
  const { provider, answer } = delayed();
  render(<ReadingView reading={reading} provider={provider} />);
  expect(screen.getByRole('status').textContent).toBe('풀이를 불러오고 있어요.');
  expect(screen.getAllByRole('img')).toHaveLength(reading.cards.length);

  await answer(interpretationOf(reading));
  expect(screen.queryByRole('status')).toBeNull();
  expect(screen.getByText(textOf(reading.cards[0]!, 'general'))).toBeTruthy();
});

test('실패하면 카드와 다시 시도 버튼을 보여 주고, 누르면 다시 요청한다', async () => {
  let isDown = true;
  const provider = providerOf(async (request) => {
    if (isDown) throw new TypeError('Failed to fetch');
    return interpretationOf(request);
  });
  render(<ReadingView reading={THREE} provider={provider} />);
  expect((await screen.findByRole('alert')).textContent).toContain('인터넷 연결');
  expect(screen.getAllByRole('img')).toHaveLength(3);
  expect(screen.queryByRole('button', { name: '새로고침' })).toBeNull();

  await userEvent.click(screen.getByRole('button', { name: '다시 시도' }));
  expect(await screen.findByRole('alert')).toBeTruthy();
  expect(provider.interpret).toHaveBeenCalledTimes(2);

  isDown = false;
  await userEvent.click(screen.getByRole('button', { name: '다시 시도' }));
  expect(await screen.findByRole('radiogroup')).toBeTruthy();
  expect(screen.queryByRole('alert')).toBeNull();
});

test('다시 시도해도 풀리지 않는 실패에는 새로고침 버튼을 보여 준다', async () => {
  const onReload = vi.fn();
  const provider = providerOf(() => Promise.reject(new ReloadRequiredError('404')));
  render(<ReadingView reading={DAILY} provider={provider} onReload={onReload} />);
  await userEvent.click(await screen.findByRole('button', { name: '새로고침' }));
  expect(onReload).toHaveBeenCalledOnce();
  expect(screen.queryByRole('button', { name: '다시 시도' })).toBeNull();
});

test.each([
  ['오늘의 카드', DAILY],
  ['3카드', THREE],
])('%s: 방금 뽑은 카드에만 뒤집을 뒷면이 있다', async (_name, reading) => {
  const { rerender } = render(<ReadingView reading={reading} provider={instant()} flip />);
  await screen.findAllByRole('article');
  expect(screen.getAllByRole('presentation')).toHaveLength(reading.cards.length);
  rerender(<ReadingView reading={reading} provider={instant()} />);
  expect(screen.queryByRole('presentation')).toBeNull();
});

test('안내는 오늘의 카드에서는 그림 바로 아래, 3카드에서는 카드 위에 둔다', async () => {
  const provider = instant();
  const notice = <p>저장하지 못했어요</p>;
  const { rerender } = render(<ReadingView reading={DAILY} provider={provider} notice={notice} />);
  await screen.findByText(textOf(DAILY.cards[0]!, 'general'));
  expectInOrder(document.body, ['역방향', '저장하지 못했어요', textOf(DAILY.cards[0]!, 'general')]);

  rerender(<ReadingView reading={THREE} provider={provider} notice={notice} />);
  await screen.findByRole('radiogroup');
  expectInOrder(document.body, ['이직해도 될까요?', '저장하지 못했어요', '과거']);
});

test('summary가 있으면 카드 풀이 위에 보여 준다', async () => {
  render(<ReadingView reading={THREE} provider={instant('세 장이 함께 말하는 것')} />);
  await screen.findByText('세 장이 함께 말하는 것');
  expectInOrder(document.body, ['세 장이 함께 말하는 것', textOf(THREE.cards[0]!, 'past')]);
});

test('모르는 provider면 카드와 안내만 보여 준다', () => {
  render(<ReadingView reading={THREE} provider={undefined} />);
  expect(screen.getByRole('status').textContent).toContain('이 기록의 풀이를 불러올 수 없어요');
  expect(screen.getAllByRole('img')).toHaveLength(3);
  expect(screen.queryByRole('button')).toBeNull();
  expect(screen.queryByRole('radiogroup')).toBeNull();
});

test('화면을 떠나면 요청을 취소한다', () => {
  const { provider } = delayed();
  const { unmount } = render(<ReadingView reading={THREE} provider={provider} />);
  const signal = provider.interpret.mock.calls[0]![1]!;
  expect(signal.aborted).toBe(false);
  unmount();
  expect(signal.aborted).toBe(true);
});

test('다른 리딩으로 바뀌면 앞의 요청을 취소하고, 늦게 온 앞의 풀이는 쓰지 않는다', async () => {
  const answers: Array<() => void> = [];
  const provider = providerOf(
    (request) =>
      new Promise((resolve) => answers.push(() => resolve(interpretationOf(request)))),
  );
  const { rerender } = render(<ReadingView reading={THREE} provider={provider} />);
  rerender(<ReadingView reading={DAILY} provider={provider} />);
  expect(provider.interpret.mock.calls[0]![1]!.aborted).toBe(true);

  await act(async () => answers[0]!());
  expect(screen.getByRole('status')).toBeTruthy();
  await act(async () => answers[1]!());
  expect(screen.getByText(textOf(DAILY.cards[0]!, 'general'))).toBeTruthy();
});

test('내용이 같은 새 객체를 받으면 다시 요청하지 않는다', async () => {
  const provider = instant();
  const { rerender } = render(<ReadingView reading={THREE} provider={provider} />);
  await screen.findByRole('radiogroup');
  rerender(<ReadingView reading={structuredClone(THREE)} provider={provider} />);
  expect(screen.queryByRole('status')).toBeNull();
  expect(provider.interpret).toHaveBeenCalledOnce();
});
