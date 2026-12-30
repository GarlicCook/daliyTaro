import { describe, expect, test } from 'vitest';
import { dailyDraw, threeCardReading } from './fixtures.ts';
import { isDeckCard, isReading, parseData } from './schema.ts';

const threeCard = threeCardReading('reading-1');
const daily = {
  ...threeCard,
  kind: 'daily',
  question: null,
  cards: [{ cardId: 'major-08', reversed: true, position: null }],
};

describe('isReading', () => {
  test('오늘의 카드와 3카드 기록을 받는다', () => {
    expect(isReading(threeCard)).toBe(true);
    expect(isReading(daily)).toBe(true);
  });

  test('모르는 provider의 기록과 더 적힌 값이 있는 기록도 받는다', () => {
    expect(isReading({ ...threeCard, providerId: 'someday-ai', memo: '메모' })).toBe(true);
  });

  test('질문은 앞뒤 공백을 빼고 1자부터 200자까지 받는다', () => {
    const withQuestion = (question: string) => isReading({ ...threeCard, question });
    expect(withQuestion('가')).toBe(true);
    expect(withQuestion('가'.repeat(200))).toBe(true);
    expect(withQuestion('가'.repeat(201))).toBe(false);
    expect(withQuestion('  \n')).toBe(false);
  });

  test.each([
    ['객체가 아님', null],
    ['빈 id', { ...threeCard, id: '' }],
    ['모르는 종류', { ...threeCard, kind: 'celtic-cross' }],
    ['날짜로 읽히지 않는 시각', { ...threeCard, createdAt: '어제' }],
    ['형식이 다른 날짜', { ...threeCard, dateKey: '2026-12-25T00:00:00.000Z' }],
    ['없는 날짜', { ...threeCard, dateKey: '2026-99-99' }],
    ['없는 provider', { ...threeCard, providerId: undefined }],
    ['질문이 없는 3카드', { ...threeCard, question: null }],
    ['질문이 있는 오늘의 카드', { ...daily, question: '될까요?' }],
    ['카드 목록이 아님', { ...threeCard, cards: 'major-00' }],
    ['카드가 모자람', { ...threeCard, cards: threeCard.cards.slice(1) }],
    [
      '자리가 겹침',
      { ...threeCard, cards: threeCard.cards.map((card) => ({ ...card, position: 'past' })) },
    ],
    ['없는 카드 id', { ...daily, cards: [{ cardId: 'major-22', reversed: false, position: null }] }],
  ])('%s: 받지 않는다', (_, value) => {
    expect(isReading(value)).toBe(false);
  });
});

test('isDeckCard: 78장에 있는 id와 방향이 있어야 한다', () => {
  expect(isDeckCard({ cardId: 'cups-14', reversed: false })).toBe(true);
  expect(isDeckCard({ cardId: 'cups-15', reversed: false })).toBe(false);
  expect(isDeckCard({ cardId: 'cups-14' })).toBe(false);
});

describe('parseData', () => {
  test('올바른 기록만 순서대로 남기고, 뺀 것이 있는지 알려 준다', () => {
    const draws = [dailyDraw('2026-12-24'), dailyDraw('2026-12-25')];
    expect(parseData({ dailyDraws: draws, readings: [threeCard, daily] })).toEqual({
      data: { dailyDraws: draws, readings: [threeCard, daily] },
      allValid: true,
    });
    expect(
      parseData({
        dailyDraws: [draws[0], { ...draws[1], card: null }],
        readings: [null, threeCard, { ...daily, id: 7 }],
      }),
    ).toEqual({ data: { dailyDraws: [draws[0]], readings: [threeCard] }, allValid: false });
  });

  test.each([[null], [[]], [{}], [{ dailyDraws: [], readings: {} }]])(
    '목록 두 개가 없는 %j는 null',
    (document) => {
      expect(parseData(document)).toBeNull();
    },
  );
});
