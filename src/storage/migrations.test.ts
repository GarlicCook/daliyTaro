import { describe, expect, test, vi } from 'vitest';
import { threeCardReading } from './fixtures.ts';
import { type Migration, MIGRATIONS, openDocument, SCHEMA_VERSION } from './migrations.ts';

const reading = threeCardReading('reading-1');
const data = { dailyDraws: [], readings: [reading] };
const textOf = (schemaVersion: unknown) => JSON.stringify({ schemaVersion, ...data });

test('앱의 스키마 버전은 1이고 이전 단계는 아직 없다', () => {
  expect(SCHEMA_VERSION).toBe(1);
  expect(openDocument(textOf(1), MIGRATIONS)).toEqual({ status: 'ready', data });
});

test('저장한 적이 없으면 빈 기록으로 시작한다', () => {
  expect(openDocument(null, MIGRATIONS)).toEqual({
    status: 'ready',
    data: { dailyDraws: [], readings: [] },
  });
});

describe('openDocument의 이전', () => {
  const steps = [1, 2, 3].map((from) =>
    vi.fn<Migration>((old) => ({ ...old, trail: `${String(old.trail ?? '')}${from}` })),
  );

  test.each([
    [1, [1, 1, 1]],
    [2, [0, 1, 1]],
    [3, [0, 0, 1]],
    [4, [0, 0, 0]],
  ])('버전 %i 문서는 남은 단계만 한 번씩 거친다', (version, calls) => {
    steps.forEach((step) => step.mockClear());
    expect(openDocument(textOf(version), steps)).toEqual({
      status: version < 4 ? 'migrated' : 'ready',
      data,
    });
    expect(steps.map((step) => step.mock.calls.length)).toEqual(calls);
  });

  test('앞 단계의 결과가 다음 단계로 들어간다', () => {
    steps.forEach((step) => step.mockClear());
    openDocument(textOf(1), steps);
    expect(steps.map((step) => step.mock.calls[0]![0].trail)).toEqual([undefined, '1', '12']);
  });

  test('앱보다 높은 버전에는 이전을 적용하지 않는다', () => {
    steps.forEach((step) => step.mockClear());
    expect(openDocument(textOf(5), steps).status).toBe('newer-schema');
    expect(steps.map((step) => step.mock.calls.length)).toEqual([0, 0, 0]);
  });
});

test.each([
  ['JSON이 아님', '{"schemaVersion":1,'],
  ['빈 글', ''],
  ['객체가 아님', '[]'],
  ['버전이 없음', textOf(undefined)],
  ['버전이 글자', textOf('1')],
  ['버전이 0', textOf(0)],
  ['버전이 소수', textOf(1.5)],
  ['목록이 없음', '{"schemaVersion":1,"readings":[]}'],
])('%s: corrupt', (_, text) => {
  expect(openDocument(text, MIGRATIONS)).toEqual({
    status: 'corrupt',
    data: { dailyDraws: [], readings: [] },
  });
});
