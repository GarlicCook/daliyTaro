import { describe, expect, test } from 'vitest';
import { CARDS, getCard } from './cards.ts';

const idsOf = (group: string, ranks: number[]) =>
  ranks.map((rank) => `${group}-${String(rank).padStart(2, '0')}`);
const range = (from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, index) => from + index);

describe('CARDS', () => {
  test('78장이고 id와 이름이 겹치지 않는다', () => {
    expect(CARDS).toHaveLength(78);
    expect(new Set(CARDS.map((card) => card.id)).size).toBe(78);
    expect(new Set(CARDS.map((card) => card.nameKo)).size).toBe(78);
    expect(new Set(CARDS.map((card) => card.nameEn)).size).toBe(78);
  });

  test('메이저는 0~21번 22장이다', () => {
    const major = CARDS.filter((card) => card.arcana === 'major');
    expect(major.map((card) => card.id)).toEqual(idsOf('major', range(0, 21)));
    expect(major.map((card) => card.rank)).toEqual(range(0, 21));
    expect(major.every((card) => card.suit === null)).toBe(true);
  });

  test.each(['wands', 'cups', 'swords', 'pentacles'])('%s는 1~14번 14장이다', (suit) => {
    const cards = CARDS.filter((card) => card.suit === suit);
    expect(cards.map((card) => card.id)).toEqual(idsOf(suit, range(1, 14)));
    expect(cards.map((card) => card.rank)).toEqual(range(1, 14));
    expect(cards.every((card) => card.arcana === 'minor')).toBe(true);
  });
});

describe('getCard', () => {
  test.each([
    ['major-00', '바보', 'The Fool'],
    ['major-08', '힘', 'Strength'],
    ['major-11', '정의', 'Justice'],
    ['major-21', '세계', 'The World'],
    ['wands-01', '완드 에이스', 'Ace of Wands'],
    ['wands-11', '완드 시종', 'Page of Wands'],
    ['cups-10', '컵 10', 'Ten of Cups'],
    ['swords-12', '소드 기사', 'Knight of Swords'],
    ['pentacles-13', '펜타클 여왕', 'Queen of Pentacles'],
    ['pentacles-14', '펜타클 왕', 'King of Pentacles'],
  ])('%s는 %s(%s)', (id, nameKo, nameEn) => {
    expect(getCard(id)).toMatchObject({ id, nameKo, nameEn });
  });

  test.each(['major-22', 'wands-00', 'wands-15', 'major-8', '', 'constructor'])(
    '없는 id %j는 undefined',
    (id) => {
      expect(getCard(id)).toBeUndefined();
    },
  );
});
