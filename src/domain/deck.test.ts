import { beforeAll, describe, expect, test } from 'vitest';
import { CARDS } from './cards.ts';
import { type DeckCard, shuffleDeck } from './deck.ts';
import { seededRandom } from './fixtures.ts';

const DECKS = 10_000;

describe('shuffleDeck', () => {
  let decks: DeckCard[][];
  beforeAll(() => {
    const random = seededRandom(1909);
    decks = Array.from({ length: DECKS }, () => shuffleDeck(random));
  });

  test('10,000벌 모두 78장이 한 번씩만 들어 있다', () => {
    const broken = decks.filter((deck) => {
      const ids = new Set(deck.map((card) => card.cardId));
      return deck.length !== 78 || !CARDS.every((card) => ids.has(card.id));
    });
    expect(broken).toHaveLength(0);
  });

  test('역방향 비율은 0.48~0.52이다', () => {
    const reversed = decks.flat().filter((card) => card.reversed).length;
    const ratio = reversed / (DECKS * 78);
    expect(ratio).toBeGreaterThanOrEqual(0.48);
    expect(ratio).toBeLessThanOrEqual(0.52);
  });

  test('어느 카드든 어느 자리에든 고르게 놓인다', () => {
    const column = new Map(CARDS.map((card, index) => [card.id, index]));
    const counts = Array.from({ length: 78 * 78 }, () => 0);
    for (const deck of decks) {
      deck.forEach((card, slot) => counts[slot * 78 + column.get(card.cardId)!]!++);
    }
    // 칸 6,084개의 기대값은 128.2, 표준편차는 11.2이다. 약 5.5배까지 허용한다.
    expect(Math.min(...counts)).toBeGreaterThan(66);
    expect(Math.max(...counts)).toBeLessThan(190);
  });
});
