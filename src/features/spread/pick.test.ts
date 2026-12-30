import { describe, expect, test } from 'vitest';
import { seededRandom } from '../../domain/fixtures.ts';
import { createDraftStore, type SpreadDraft } from '../../storage/draft.ts';
import { fakeArea } from '../../storage/fixtures.ts';
import { pickedCards, positionOf, startDraft, togglePick } from './pick.ts';

const start = () => startDraft('이직해도 될까요?', seededRandom(1));
const press = (draft: SpreadDraft, ...places: number[]) => places.reduce(togglePick, draft);

test('시작할 때 78자리가 모두 정해지고, 자리는 비어 있다', () => {
  const draft = start();
  expect(draft.question).toBe('이직해도 될까요?');
  expect(new Set(draft.deck.map(({ cardId }) => cardId)).size).toBe(78);
  expect(new Set(draft.deck.map(({ reversed }) => reversed)).size).toBe(2);
  expect(pickedCards(draft)).toEqual([]);
});

describe('카드 누르기', () => {
  test('누른 순서대로 과거, 현재, 미래에 놓이고, 덱은 바뀌지 않는다', () => {
    const before = start();
    const draft = press(before, 40, 0, 77);
    expect(draft.picks).toEqual({ past: 40, present: 0, future: 77 });
    expect(draft.deck).toEqual(before.deck);
    expect(pickedCards(draft)).toEqual([
      { ...before.deck[40], position: 'past' },
      { ...before.deck[0], position: 'present' },
      { ...before.deck[77], position: 'future' },
    ]);
    expect([40, 0, 77, 1].map((place) => positionOf(draft.picks, place))).toEqual([
      'past',
      'present',
      'future',
      undefined,
    ]);
  });

  test('놓은 카드를 다시 누르면 그 자리만 비고, 다음 카드는 가장 앞의 빈자리에 들어간다', () => {
    const three = press(start(), 1, 2, 3);
    expect(press(three, 2).picks).toEqual({ past: 1, present: null, future: 3 });
    expect(press(three, 2, 9).picks).toEqual({ past: 1, present: 9, future: 3 });
    // 뺀 순서가 아니라 자리 순서로 채운다.
    expect(press(three, 3, 1, 8).picks).toEqual({ past: 8, present: 2, future: null });
    expect(press(three, 3, 1, 8, 9).picks).toEqual({ past: 8, present: 2, future: 9 });
    expect(pickedCards(press(three, 1)).map(({ position }) => position)).toEqual([
      'present',
      'future',
    ]);
  });

  test('세 자리가 차 있으면 다른 카드를 눌러도 바뀌지 않는다', () => {
    const three = press(start(), 1, 2, 3);
    expect(togglePick(three, 4)).toEqual(three);
  });
});

test('초안을 되살리면 질문과 놓은 카드가 그대로이고, 이어서 고른 결과도 같다', () => {
  const area = fakeArea();
  const draft = press(start(), 40, 0);
  createDraftStore(() => area).save(draft);

  const restored = createDraftStore(() => area).load()!;
  expect(restored).toEqual(draft);
  expect(press(restored, 40).picks).toEqual({ past: null, present: 0, future: null });
  expect(pickedCards(press(restored, 77))).toEqual(pickedCards(press(draft, 77)));
});
