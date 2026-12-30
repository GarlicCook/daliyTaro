import { describe, expect, test } from 'vitest';
import { seededRandom } from './fixtures.ts';
import { createRandomSource, cryptoRandom, newId } from './random.ts';

/** values를 차례로 내놓는 원천으로 nextInt(max)를 한 번 부르고, 값과 소비한 개수를 돌려준다. */
function drawFrom(values: number[], max: number) {
  let used = 0;
  const value = createRandomSource(() => values[used++]!).nextInt(max);
  return { value, used };
}

describe('nextInt', () => {
  test('78,000번 뽑으면 0~77이 각각 1,000번의 ±15% 안에서 나온다', () => {
    const random = seededRandom(20261225);
    const counts = Array.from({ length: 78 }, () => 0);
    for (let i = 0; i < 78_000; i++) counts[random.nextInt(78)]!++;

    expect(counts).toHaveLength(78);
    expect(Math.min(...counts)).toBeGreaterThanOrEqual(850);
    expect(Math.max(...counts)).toBeLessThanOrEqual(1150);
  });

  // 2^32를 78로 나눈 나머지는 22이므로 2^32 - 22부터가 버리는 구간이다.
  test.each([
    ['가장 큰 값 2^32 - 1', 2 ** 32 - 1],
    ['버리는 구간의 첫 값 2^32 - 22', 2 ** 32 - 22],
  ])('%s은 버리고 다시 뽑는다', (_, rejected) => {
    expect(drawFrom([rejected, rejected, 5], 78)).toEqual({ value: 5, used: 3 });
  });

  test('버리는 구간 바로 앞의 값은 그대로 쓴다', () => {
    expect(drawFrom([2 ** 32 - 23, 5], 78)).toEqual({ value: 77, used: 1 });
  });

  test('2^32가 max로 나누어떨어지면 버리는 값이 없다', () => {
    expect(drawFrom([2 ** 32 - 1, 0], 2)).toEqual({ value: 1, used: 1 });
    expect(drawFrom([2 ** 32 - 1, 0], 2 ** 32)).toEqual({ value: 2 ** 32 - 1, used: 1 });
  });
});

test('cryptoRandom은 범위 안의 정수를 돌려준다', () => {
  const values = Array.from({ length: 1000 }, () => cryptoRandom.nextInt(78));
  expect(values.filter((value) => !Number.isInteger(value) || value < 0 || value > 77)).toEqual([]);
});

describe('newId', () => {
  test('32비트 난수 4개를 자릿수를 맞춘 16진수로 잇는다', () => {
    const values = [0, 1, 0xabcdef, 2 ** 32 - 1];
    const random = createRandomSource(() => values.shift()!);
    expect(newId(random)).toBe('000000000000000100abcdefffffffff');
  });

  test('10,000개를 만들어도 겹치지 않는다', () => {
    const random = seededRandom(1);
    expect(new Set(Array.from({ length: 10_000 }, () => newId(random))).size).toBe(10_000);
  });
});
