import { describe, expect, test } from 'vitest';
import { seededRandom } from './fixtures.ts';
import { createReading, normalizeQuestion } from './reading.ts';

describe('normalizeQuestion', () => {
  test('앞뒤 공백을 빼고 안쪽 공백은 그대로 둔다', () => {
    expect(normalizeQuestion('  이직해도  될까요?\n')).toBe('이직해도  될까요?');
  });

  test.each(['', '   ', '\n\t', '\u3000', '\u200b', '\u3164 \u3164'])('보이는 글자가 없는 %j는 null', (input) => {
    expect(normalizeQuestion(input)).toBeNull();
  });

  test('공백을 뺀 길이로 200자까지 받고 201자는 null', () => {
    const longest = '가'.repeat(200);
    expect(normalizeQuestion(` ${longest} `)).toBe(longest);
    expect(normalizeQuestion(`${longest}가`)).toBeNull();
  });
});

describe('createReading', () => {
  const content = {
    kind: 'daily' as const,
    question: null,
    cards: [{ cardId: 'major-08', reversed: true, position: null }],
    providerId: 'builtin',
  };

  test('내용은 그대로 두고, 누른 순간의 시각과 기기 시간대의 날짜를 적는다', () => {
    // 서울은 12월 26일 00:00, UTC는 12월 25일 15:00
    const reading = createReading(content, new Date('2026-12-26T00:00:00+09:00'), seededRandom(1));
    expect(reading).toEqual({
      ...content,
      id: expect.stringMatching(/^[0-9a-f]{32}$/),
      createdAt: '2026-12-25T15:00:00.000Z',
      dateKey: '2026-12-26',
    });
  });

  test('같은 순간에 만들어도 id가 다르다', () => {
    const random = seededRandom(1);
    const now = new Date('2026-12-26T00:00:00+09:00');
    expect(createReading(content, now, random).id).not.toBe(createReading(content, now, random).id);
  });
});
