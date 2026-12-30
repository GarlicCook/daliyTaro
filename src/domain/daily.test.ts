import { describe, expect, test } from 'vitest';
import { CARDS } from './cards.ts';
import { dateKey } from './clock.ts';
import { appendDailyDraw, type DailyDraw, decideDaily } from './daily.ts';

const drawOf = (key: string, drawnAt = `${key}T00:00:00.000Z`): DailyDraw => ({
  dateKey: key,
  card: { cardId: 'major-00', reversed: false },
  drawnAt,
  readingId: `reading-${key}`,
});

const localNoon = (year: number, month: number, day: number) =>
  new Date(year, month - 1, day, 12);

/** 시계가 now인 기기에서 오늘의 카드를 연다. 뽑을 수 있으면 매번 다른 카드를 뽑아 목록에 넣는다. */
function createDevice() {
  let dailyDraws: DailyDraw[] = [];
  let drawCount = 0;
  return {
    open(now: Date): DailyDraw {
      const todayKey = dateKey(now);
      const drawn = decideDaily(todayKey, dailyDraws);
      if (drawn) return drawn;
      const draw = {
        ...drawOf(todayKey, now.toISOString()),
        card: { cardId: CARDS[drawCount++]!.id, reversed: false },
      };
      dailyDraws = appendDailyDraw(dailyDraws, draw);
      return draw;
    },
    dates: () => dailyDraws.map((draw) => draw.dateKey),
  };
}

describe('decideDaily', () => {
  test('오늘 날짜로 뽑은 카드가 있으면 그 카드를 돌려준다', () => {
    const today = drawOf('2026-12-25');
    const dailyDraws = [drawOf('2026-12-24'), today, drawOf('2026-12-26')];
    expect(decideDaily('2026-12-25', dailyDraws)).toBe(today);
  });

  test('오늘 날짜로 뽑은 카드가 없으면 null이라 뽑을 수 있다', () => {
    expect(decideDaily('2026-12-25', [])).toBeNull();
    expect(
      decideDaily('2026-12-25', [drawOf('2026-12-24'), drawOf('2026-12-26')]),
    ).toBeNull();
  });

  test('같은 날짜에는 두 번째 카드를 뽑지 않는다', () => {
    const device = createDevice();
    const first = device.open(new Date(2026, 11, 25, 0, 0, 0));
    expect(device.open(new Date(2026, 11, 25, 23, 59, 59))).toBe(first);
    expect(device.dates()).toEqual(['2026-12-25']);
  });

  test('5일 앞선 시계로 뽑고 바로잡아 매일 뽑으면, 그날이 왔을 때 그때 뽑은 카드가 나온다', () => {
    const device = createDevice();
    const early = device.open(localNoon(2026, 12, 30));
    for (let day = 25; day <= 29; day++) {
      expect(device.open(localNoon(2026, 12, day)).card).not.toEqual(early.card);
    }

    expect(device.open(localNoon(2026, 12, 30))).toBe(early);
    expect(device.dates()).toEqual([
      '2026-12-30',
      '2026-12-25',
      '2026-12-26',
      '2026-12-27',
      '2026-12-28',
      '2026-12-29',
    ]);
  });

  test('D에 뽑고 D+1에 뽑은 뒤 D로 돌아가면 D의 카드가 나온다', () => {
    const device = createDevice();
    const first = device.open(localNoon(2026, 12, 31));
    const second = device.open(localNoon(2027, 1, 1));

    expect(second.card).not.toEqual(first.card);
    expect(device.open(localNoon(2026, 12, 31))).toBe(first);
    expect(device.open(localNoon(2027, 1, 1))).toBe(second);
    expect(device.dates()).toEqual(['2026-12-31', '2027-01-01']);
  });
});

describe('appendDailyDraw', () => {
  const keyAfter = (days: number) => dateKey(localNoon(2027, 3, 1 + days));
  const sixty = Array.from({ length: 60 }, (_, index) => drawOf(keyAfter(index)));

  test('60건까지는 모두 남고, 넘으면 먼저 넣은 것부터 빠진다', () => {
    const added = drawOf(keyAfter(60));
    expect(appendDailyDraw(sixty.slice(0, 59), added)).toEqual([...sixty.slice(0, 59), added]);
    expect(appendDailyDraw(sixty, added)).toEqual([...sixty.slice(1), added]);
    expect(sixty).toHaveLength(60);
  });

  test('뽑은 시각이 더 뒤인 60건이 있어도, 시계를 되돌려 방금 뽑은 날짜는 남아 다시 뽑을 수 없다', () => {
    const justDrawn = drawOf('2026-12-25');
    expect(sixty.every((draw) => draw.drawnAt > justDrawn.drawnAt)).toBe(true);

    const dailyDraws = appendDailyDraw(sixty, justDrawn);
    expect(dailyDraws).toHaveLength(60);
    expect(decideDaily('2026-12-25', dailyDraws)).toBe(justDrawn);
  });
});
