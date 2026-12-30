import { afterEach, describe, expect, test, vi } from 'vitest';
import { dateKey, nextMidnight, systemClock } from './clock.ts';

const useTimeZone = (timeZone: string) => vi.stubEnv('TZ', timeZone);

afterEach(() => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

test('systemClock은 현재 시각을 돌려준다', () => {
  vi.useFakeTimers({ now: new Date('2026-12-25T03:04:05.678Z') });
  expect(systemClock.now()).toEqual(new Date('2026-12-25T03:04:05.678Z'));
});

describe('dateKey', () => {
  test('서울에서 23:59:59까지는 그날이고 00:00:00부터 다음 날이다', () => {
    useTimeZone('Asia/Seoul');
    expect(dateKey(new Date('2026-12-25T23:59:59.999+09:00'))).toBe('2026-12-25');
    expect(dateKey(new Date('2026-12-26T00:00:00+09:00'))).toBe('2026-12-26');
  });

  test('같은 순간이라도 서울과 로스앤젤레스의 날짜가 다르다', () => {
    const instant = new Date('2026-12-25T00:00:00Z');
    useTimeZone('Asia/Seoul');
    expect(dateKey(instant)).toBe('2026-12-25');
    useTimeZone('America/Los_Angeles');
    expect(dateKey(instant)).toBe('2026-12-24');
  });

  test('12월 31일 다음은 새해 1월 1일이고 한 자리 달과 날은 0을 채운다', () => {
    useTimeZone('Asia/Seoul');
    expect(dateKey(new Date('2026-12-31T23:59:59+09:00'))).toBe('2026-12-31');
    expect(dateKey(new Date('2027-01-01T00:00:00+09:00'))).toBe('2027-01-01');
  });

  test('윤년의 2월 29일', () => {
    useTimeZone('Asia/Seoul');
    expect(dateKey(new Date('2028-02-29T12:00:00+09:00'))).toBe('2028-02-29');
  });
});

describe('nextMidnight', () => {
  test.each([
    ['평일', '2026-12-25T23:59:59+09:00', '2026-12-26T00:00:00+09:00'],
    ['정확히 자정이면 다음 날 자정', '2026-12-25T00:00:00+09:00', '2026-12-26T00:00:00+09:00'],
    ['해가 바뀔 때', '2026-12-31T08:00:00+09:00', '2027-01-01T00:00:00+09:00'],
    ['윤년 2월 28일', '2028-02-28T08:00:00+09:00', '2028-02-29T00:00:00+09:00'],
    ['윤년 2월 29일', '2028-02-29T08:00:00+09:00', '2028-03-01T00:00:00+09:00'],
  ])('서울, %s: %s → %s', (_, now, next) => {
    useTimeZone('Asia/Seoul');
    expect(nextMidnight(new Date(now))).toEqual(new Date(next));
  });

  test('카이로 2026-04-24는 자정이 없어 01:00에 시작한다', () => {
    useTimeZone('Africa/Cairo');
    const now = new Date('2026-04-23T23:59:59+02:00');
    const next = nextMidnight(now);

    expect(next).toEqual(new Date('2026-04-24T01:00:00+03:00'));
    expect([next.getHours(), next.getMinutes()]).toEqual([1, 0]);
    expect(dateKey(now)).toBe('2026-04-23');
    expect(dateKey(new Date(next.getTime() - 1))).toBe('2026-04-23');
    expect(dateKey(next)).toBe('2026-04-24');
  });
});
