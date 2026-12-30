import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { Clock } from '../domain/clock.ts';
import { seededRandom } from '../domain/fixtures.ts';
import {
  blockedArea,
  dailyDraw,
  type FakeArea,
  fakeArea,
  threeCardReading,
  threeCardReadings,
} from './fixtures.ts';
import type { Migration } from './migrations.ts';
import { BACKUP_PREFIX, STORE_KEY, type StorageArea } from './schema.ts';
import { createStore, findReading, type StoreOptions } from './store.ts';

const TODAY = '2026-12-25';
const NOON = new Date(`${TODAY}T12:00:00+09:00`);

/** 저장소를 만든다. 같은 area로 다시 부르면 새로고침이나 다른 탭이 된다. */
let seed = 0;
const openStore = (area: () => StorageArea, options: StoreOptions = {}) =>
  createStore({ area, clock: { now: () => NOON }, random: seededRandom(++seed), ...options });
beforeEach(() => {
  seed = 0;
});

const documentOf = (content: object, schemaVersion = 1) =>
  JSON.stringify({ schemaVersion, dailyDraws: [], readings: [], ...content });
const areaWith = (text: string) => fakeArea({ [STORE_KEY]: text });
const savedIn = (area: FakeArea) => JSON.parse(area.items.get(STORE_KEY)!);
const backupsIn = (area: FakeArea) =>
  [...area.items].filter(([key]) => key.startsWith(BACKUP_PREFIX)).map(([, text]) => text);
const idsOf = (readings: readonly { id: string }[]) => readings.map(({ id }) => id);

describe('평소의 저장', () => {
  test('저장한 적이 없으면 아무것도 쓰지 않고 빈 기록으로 시작한다', () => {
    const area = fakeArea();
    expect(openStore(() => area).getSnapshot()).toEqual({
      mode: 'normal',
      notice: null,
      dailyDraws: [],
      readings: [],
      unsaved: [],
      slotsLeft: null,
      oldestBackupAt: null,
    });
    expect(area.items.size).toBe(0);
  });

  test('기록은 최신순으로 저장되고 새로고침한 뒤에도 같다', () => {
    const area = fakeArea();
    const store = openStore(() => area);
    expect(store.addReading(threeCardReading('first'))).toBe('saved');
    expect(store.addReading(threeCardReading('second'))).toBe('saved');

    expect(savedIn(area)).toEqual({
      schemaVersion: 1,
      dailyDraws: [],
      readings: [threeCardReading('second'), threeCardReading('first')],
    });
    expect(openStore(() => area).getSnapshot()).toEqual(store.getSnapshot());
  });

  test('같은 기록은 두 번 저장되지 않는다', () => {
    const area = fakeArea();
    const store = openStore(() => area);
    expect(store.addReading(threeCardReading('once'))).toBe('saved');
    expect(store.addReading(threeCardReading('once'))).toBe('saved');
    expect(idsOf(store.getSnapshot().readings)).toEqual(['once']);
  });

  test('저장할 때마다 새 snapshot을 만들고, 바뀐 것이 없으면 같은 snapshot을 돌려준다', () => {
    const area = fakeArea();
    const store = openStore(() => area);
    const before = store.getSnapshot();
    expect(store.getSnapshot()).toBe(before);
    store.addReading(threeCardReading('new'));
    expect(before.readings).toEqual([]);
    expect(store.getSnapshot()).not.toBe(before);
  });
});

describe('오늘의 카드', () => {
  test('뽑은 카드를 dailyDraws와 기록에 함께 저장하고, 같은 날에는 그 카드를 돌려준다', () => {
    const area = fakeArea();
    const store = openStore(() => area);
    const draw = store.drawDaily('builtin');

    expect(draw).toEqual({
      dateKey: TODAY,
      card: { cardId: expect.any(String), reversed: expect.any(Boolean) },
      drawnAt: NOON.toISOString(),
      readingId: expect.stringMatching(/^[0-9a-f]{32}$/),
    });
    expect(savedIn(area)).toEqual({
      schemaVersion: 1,
      dailyDraws: [draw],
      readings: [
        {
          id: draw.readingId,
          kind: 'daily',
          createdAt: draw.drawnAt,
          dateKey: TODAY,
          question: null,
          cards: [{ ...draw.card, position: null }],
          providerId: 'builtin',
        },
      ],
    });
    expect(store.drawDaily('builtin')).toEqual(draw);
    expect(openStore(() => area).drawDaily('builtin')).toEqual(draw);
    expect(savedIn(area).readings).toHaveLength(1);
  });

  test('날짜가 바뀌면 새로 뽑고, 날짜를 되돌리면 그날의 카드가 나온다', () => {
    let now = NOON;
    const clock: Clock = { now: () => now };
    const area = fakeArea();
    const store = openStore(() => area, { clock });
    const first = store.drawDaily('builtin');
    now = new Date('2026-12-26T00:00:00+09:00');
    const second = store.drawDaily('builtin');
    expect([first.dateKey, second.dateKey]).toEqual([TODAY, '2026-12-26']);
    now = NOON;
    expect(store.drawDaily('builtin')).toEqual(first);
  });

  test('dailyDraws는 저장한 순서로 마지막 60건만 남는다', () => {
    const dates = Array.from({ length: 60 }, (_, index) =>
      new Date(Date.UTC(2027, 0, 1 + index)).toISOString().slice(0, 10),
    );
    const area = areaWith(documentOf({ dailyDraws: dates.map((date) => dailyDraw(date)) }));
    openStore(() => area).drawDaily('builtin');
    expect(savedIn(area).dailyDraws.map((draw: { dateKey: string }) => draw.dateKey)).toEqual([
      ...dates.slice(1),
      TODAY,
    ]);
  });

  test('저장소 두 개가 차례로 뽑으면 두 번째는 첫 번째 카드를 받는다', () => {
    const area = fakeArea();
    const [first, second] = [openStore(() => area), openStore(() => area)];
    const alone = openStore(() => fakeArea());
    const draw = first.drawDaily('builtin');

    // 난수가 서로 달라, 따로 뽑았다면 다른 카드였다.
    expect(second.getSnapshot().dailyDraws).toEqual([]);
    expect(alone.drawDaily('builtin').card).not.toEqual(draw.card);
    expect(second.drawDaily('builtin')).toEqual(draw);
    expect(second.getSnapshot().dailyDraws).toEqual([draw]);
    expect(savedIn(area).readings).toHaveLength(1);
  });
});

describe('지우기', () => {
  test('오늘의 카드 기록을 지워도 같은 날 다시 뽑을 수 없다', () => {
    const area = fakeArea();
    const store = openStore(() => area);
    const draw = store.drawDaily('builtin');
    store.addReading(threeCardReading('kept'));

    expect(store.deleteReading(draw.readingId)).toBe(true);
    expect(idsOf(savedIn(area).readings)).toEqual(['kept']);
    expect(store.deleteAllReadings()).toBe(true);
    expect(savedIn(area).readings).toEqual([]);
    expect(openStore(() => area).drawDaily('builtin')).toEqual(draw);
  });

  test('다른 탭이 방금 저장한 기록은 남기고 고른 기록만 지운다', () => {
    const area = fakeArea();
    const [store, other] = [openStore(() => area), openStore(() => area)];
    store.addReading(threeCardReading('mine'));
    other.addReading(threeCardReading('theirs'));
    store.deleteReading('mine');
    expect(idsOf(savedIn(area).readings)).toEqual(['theirs']);
  });

  test('저장에 실패하면 false를 돌려주고 기록을 그대로 둔다', () => {
    const area = areaWith(documentOf({ readings: threeCardReadings(2) }));
    const store = openStore(() => area);
    const before = new Map(area.items);
    area.quota = 0;
    expect(store.deleteReading('reading-0')).toBe(false);
    expect(store.deleteAllReadings()).toBe(false);
    expect(area.items).toEqual(before);
    expect(idsOf(store.getSnapshot().readings)).toEqual(['reading-1', 'reading-0']);
  });
});

describe('상황 1: 기록 2,000건에 도달', () => {
  const fullArea = () => areaWith(documentOf({ readings: threeCardReadings(2000) }));

  test('새 기록은 full을 돌려주고 기존 2,000건은 그대로다. 새 기록은 이 탭에서 볼 수 있다', () => {
    const area = fullArea();
    const before = new Map(area.items);
    const store = openStore(() => area);
    const reading = threeCardReading('new');

    expect(store.addReading(reading)).toBe('full');
    expect(area.items).toEqual(before);
    const snapshot = store.getSnapshot();
    expect(snapshot.readings).toEqual(threeCardReadings(2000));
    expect(snapshot.unsaved).toEqual([{ reading, status: 'full' }]);
    expect(findReading(snapshot, 'new')).toEqual(reading);
    expect(findReading(openStore(() => area).getSnapshot(), 'new')).toBeUndefined();
  });

  test('사용자가 동의한 호출에서만 가장 오래된 1건이 바뀐다', () => {
    const area = fullArea();
    const store = openStore(() => area);
    const reading = threeCardReading('new');
    expect(store.addReading(reading)).toBe('full');
    expect(store.addReading(reading, 'reading-0')).toBe('saved');
    expect(savedIn(area).readings).toEqual([reading, ...threeCardReadings(2000).slice(0, -1)]);
    expect(store.getSnapshot().unsaved).toEqual([]);
  });

  test('동의한 기록이 그사이 가장 오래된 기록이 아니게 되면 지우지 않고 다시 full을 돌려준다', () => {
    const area = fullArea();
    const [store, other] = [openStore(() => area), openStore(() => area)];
    const reading = threeCardReading('new');
    store.addReading(reading);
    other.addReading(threeCardReading('theirs'), 'reading-0');

    const before = new Map(area.items);
    expect(store.addReading(reading, 'reading-0')).toBe('full');
    expect(area.items).toEqual(before);
    expect(store.getSnapshot().readings.at(-1)!.id).toBe('reading-1');
  });

  test('동의하기 전에 자리가 났으면 아무것도 지우지 않고 저장한다', () => {
    const area = fullArea();
    const store = openStore(() => area);
    store.addReading(threeCardReading('new'));
    store.deleteReading('reading-1000');
    expect(store.addReading(threeCardReading('new'), 'reading-0')).toBe('saved');
    expect(savedIn(area).readings).toHaveLength(2000);
    expect(savedIn(area).readings.at(-1).id).toBe('reading-0');
  });

  test('저장하지 않기로 한 기록은 그 답과 함께 이 탭에만 남는다', () => {
    const area = fullArea();
    const before = area.items.get(STORE_KEY);
    const store = openStore(() => area);
    const reading = threeCardReading('new');
    store.addReading(reading);
    store.declineSaving('new');
    expect(store.getSnapshot().unsaved).toEqual([{ reading, status: 'declined' }]);
    expect(findReading(store.getSnapshot(), 'new')).toEqual(reading);
    expect(area.items.get(STORE_KEY)).toBe(before);
  });

  test('오늘의 카드는 dailyDraws에만 저장되고, 기록은 동의한 뒤에 저장된다', () => {
    const area = fullArea();
    const store = openStore(() => area);
    const draw = store.drawDaily('builtin');
    expect(savedIn(area)).toEqual({
      schemaVersion: 1,
      dailyDraws: [draw],
      readings: threeCardReadings(2000),
    });
    expect(openStore(() => area).drawDaily('builtin')).toEqual(draw);

    const { reading, status } = store.getSnapshot().unsaved[0]!;
    expect(status).toBe('full');
    expect(store.addReading(reading, 'reading-0')).toBe('saved');
    expect(savedIn(area).readings[0].id).toBe(draw.readingId);
    expect(savedIn(area).dailyDraws).toEqual([draw]);
  });
});

test('상황 2: 기록 1,900건부터 남은 자리 수를 알려 준다', () => {
  const area = areaWith(documentOf({ readings: threeCardReadings(1899) }));
  const store = openStore(() => area);
  expect(store.getSnapshot().slotsLeft).toBeNull();
  store.addReading(threeCardReading('new'));
  expect(store.getSnapshot().slotsLeft).toBe(100);
  const full = areaWith(documentOf({ readings: threeCardReadings(2000) }));
  expect(openStore(() => full).getSnapshot().slotsLeft).toBe(0);
});

test('상황 3: 질문이 1~200자가 아닌 기록은 저장하지 않는다', () => {
  const area = fakeArea();
  const store = openStore(() => area);
  for (const question of ['', '   ', '가'.repeat(201)]) {
    expect(() => store.addReading(threeCardReading('bad', question))).toThrow(TypeError);
  }
  expect(area.items.size).toBe(0);
  expect(store.addReading(threeCardReading('short', '가'))).toBe('saved');
  expect(store.addReading(threeCardReading('long', '가'.repeat(200)))).toBe('saved');
  expect(idsOf(openStore(() => area).getSnapshot().readings)).toEqual(['long', 'short']);
});

describe('상황 4: JSON 파손, 봉투 형식 오류', () => {
  test.each([
    ['JSON 파손', `${documentOf({ readings: threeCardReadings(2) }).slice(0, -5)}\u0000\ud83c 끝\r\n`],
    ['봉투 형식 오류', '{"schemaVersion":1,"readings":"없음"}'],
  ])('%s: 원문을 그대로 백업하고 빈 문서를 저장한 뒤 시작한다', (_, original) => {
    const area = areaWith(original);
    const store = openStore(() => area);
    expect(store.getSnapshot()).toMatchObject({ mode: 'normal', notice: 'corrupt', readings: [] });
    expect(area.items).toEqual(
      new Map([
        [STORE_KEY, '{"schemaVersion":1,"dailyDraws":[],"readings":[]}'],
        [`${STORE_KEY}:corrupt:${NOON.toISOString()}`, original],
      ]),
    );
    expect(store.addReading(threeCardReading('new'))).toBe('saved');
    expect(store.getSnapshot().notice).toBe('corrupt');
  });

  test('다섯 번 연달아 열어도 백업은 1건이고 매번 일반 모드다', () => {
    const area = areaWith('{파손');
    for (let time = 1; time <= 5; time++) {
      const { mode, notice } = openStore(() => area).getSnapshot();
      expect({ mode, notice }).toEqual({ mode: 'normal', notice: time === 1 ? 'corrupt' : null });
      expect(backupsIn(area)).toEqual(['{파손']);
    }
  });

  test('똑같이 파손된 문서가 다섯 번 나타나도 백업은 1건이고 매번 일반 모드다', () => {
    const area = fakeArea();
    for (let time = 1; time <= 5; time++) {
      area.items.set(STORE_KEY, '{파손');
      expect(openStore(() => area).getSnapshot().mode).toBe('normal');
      expect(backupsIn(area)).toEqual(['{파손']);
    }
  });
});

describe('상황 5: 백업이 이미 3건이거나 백업 저장이 실패', () => {
  /** 서로 다르게 파손된 문서를 네 번 연다. 시계가 멈춰 있어도 백업끼리 덮어쓰지 않아야 한다. */
  function corruptFourTimes() {
    const area = fakeArea();
    for (const text of ['{파손1', '{파손2', '{파손3']) {
      area.items.set(STORE_KEY, text);
      expect(openStore(() => area).getSnapshot().mode).toBe('normal');
    }
    area.items.set(STORE_KEY, '{파손4');
    return area;
  }

  test('네 번째 파손에서는 백업 3건과 원본이 그대로이고 메모리 모드가 된다', () => {
    const area = corruptFourTimes();
    const before = new Map(area.items);
    expect(backupsIn(area)).toEqual(['{파손1', '{파손2', '{파손3']);

    const store = openStore(() => area);
    expect(store.getSnapshot()).toMatchObject({
      mode: 'memory',
      notice: 'backup-failed',
      oldestBackupAt: NOON.toISOString(),
    });
    const draw = store.drawDaily('builtin');
    expect(store.addReading(threeCardReading('new'))).toBe('memory');
    expect(store.drawDaily('builtin')).toEqual(draw);
    expect(idsOf(store.getSnapshot().readings)).toEqual(['new', draw.readingId]);
    expect(store.deleteReading('new')).toBe(true);
    expect(area.items).toEqual(before);
  });

  test('백업 저장이 실패하면 원본을 건드리지 않고, 읽을 수 있는 기록은 메모리에서 보여 준다', () => {
    const original = documentOf({ readings: [threeCardReading('good'), { id: 'bad' }] });
    const area = areaWith(original);
    area.quota = original.length;
    const store = openStore(() => area);
    expect(store.getSnapshot()).toMatchObject({
      mode: 'memory',
      notice: 'backup-failed',
      oldestBackupAt: null,
      readings: [threeCardReading('good')],
    });
    store.drawDaily('builtin');
    expect(area.items).toEqual(new Map([[STORE_KEY, original]]));
  });

  test('동의하면 가장 오래된 백업 1건만 지우고, 메모리에서 만든 기록까지 저장하며 이어 간다', () => {
    const area = corruptFourTimes();
    const store = openStore(() => area);
    const draw = store.drawDaily('builtin');
    store.addReading(threeCardReading('new'));

    store.discardOldestBackup();
    expect(backupsIn(area)).toEqual(['{파손2', '{파손3', '{파손4']);
    const snapshot = store.getSnapshot();
    expect(snapshot).toMatchObject({ mode: 'normal', notice: 'corrupt', unsaved: [] });
    expect(idsOf(snapshot.readings)).toEqual(['new', draw.readingId]);
    expect(savedIn(area)).toMatchObject({ dailyDraws: [draw], readings: snapshot.readings });
  });

  test('메모리에서 지운 기록은 이어 갈 때 되살아나지 않는다', () => {
    const area = corruptFourTimes();
    area.items.set(STORE_KEY, documentOf({ readings: [...threeCardReadings(2), { id: 'bad' }] }));
    const store = openStore(() => area);
    store.deleteReading('reading-0');
    store.discardOldestBackup();
    expect(idsOf(savedIn(area).readings)).toEqual(['reading-1']);
  });

  test('백업이 막힌 상태가 아니면 백업을 지우지 않는다', () => {
    const area = areaWith('{파손');
    const store = openStore(() => area);
    store.discardOldestBackup();
    expect(backupsIn(area)).toEqual(['{파손']);
  });
});

describe('상황 6: 일부 기록만 오류', () => {
  const good = threeCardReadings(2);
  const original = documentOf({
    dailyDraws: [dailyDraw('2026-12-24'), { ...dailyDraw(TODAY), card: null }],
    readings: [good[0], { ...threeCardReading('bad'), cards: [{ cardId: 'major-22' }] }, good[1]],
  });

  test('원문을 백업하고 잘못된 기록만 뺀 문서를 저장한다', () => {
    const area = areaWith(original);
    expect(openStore(() => area).getSnapshot()).toMatchObject({
      mode: 'normal',
      notice: 'invalid-records',
      readings: good,
    });
    expect(backupsIn(area)).toEqual([original]);
    expect(savedIn(area)).toEqual({
      schemaVersion: 1,
      dailyDraws: [dailyDraw('2026-12-24')],
      readings: good,
    });
  });

  test('다섯 번 연달아 열어도 백업은 1건이고 매번 일반 모드이며, 첫 번째 뒤에는 잘못된 기록이 없다', () => {
    const area = areaWith(original);
    for (let time = 1; time <= 5; time++) {
      const { mode, notice, readings } = openStore(() => area).getSnapshot();
      expect({ mode, notice, readings }).toEqual({
        mode: 'normal',
        notice: time === 1 ? 'invalid-records' : null,
        readings: good,
      });
      expect(backupsIn(area)).toEqual([original]);
      expect(savedIn(area).readings).toEqual(good);
    }
  });

  test('정리한 문서를 저장하지 못해 원문이 남아도, 다시 열 때 백업이 늘지 않는다', () => {
    const area = areaWith(original);
    const setItem = area.setItem.bind(area);
    area.setItem = (key, value) => {
      if (key === STORE_KEY) throw new DOMException('용량 초과', 'QuotaExceededError');
      setItem(key, value);
    };
    for (let time = 1; time <= 5; time++) {
      expect(openStore(() => area).getSnapshot().mode).toBe('normal');
      expect(area.items.get(STORE_KEY)).toBe(original);
      expect(backupsIn(area)).toEqual([original]);
    }
  });
});

test('상황 7: 앱보다 높은 버전의 문서는 바꾸지 않고, 뽑기와 결과는 메모리에서 된다', () => {
  const area = areaWith('{"schemaVersion":2,"entries":[]}');
  const before = new Map(area.items);
  const store = openStore(() => area);
  expect(store.getSnapshot()).toMatchObject({ mode: 'read-only', notice: 'newer-schema' });

  const draw = store.drawDaily('builtin');
  const reading = threeCardReading('new');
  expect(store.addReading(reading)).toBe('memory');
  expect(store.drawDaily('builtin')).toEqual(draw);
  const snapshot = store.getSnapshot();
  expect(findReading(snapshot, 'new')).toEqual(reading);
  expect(findReading(snapshot, draw.readingId)?.cards).toEqual([{ ...draw.card, position: null }]);
  expect(snapshot.unsaved.map(({ status }) => status)).toEqual(['memory', 'memory']);

  store.deleteReading('new');
  store.deleteAllReadings();
  store.discardOldestBackup();
  expect(area.items).toEqual(before);
});

describe('상황 8: 앱보다 낮은 버전', () => {
  // 시험용 스키마: v1에는 providerId가 없고, v2에서 더해졌다.
  const withoutProvider = { ...threeCardReading('old'), providerId: undefined };
  const original = documentOf({ readings: [withoutProvider] });
  const mapReadings = (old: Record<string, unknown>, change: object) => ({
    ...old,
    readings: (old.readings as object[]).map((reading) => ({ ...reading, ...change })),
  });

  test('단계를 순서대로 한 번씩 적용하고 모두 성공한 뒤에 저장한다', () => {
    const area = areaWith(original);
    const calls: string[] = [];
    const migrations: Migration[] = [
      (old) => {
        calls.push('v1→v2');
        return mapReadings(old, { providerId: 'v2' });
      },
      (old) => {
        calls.push('v2→v3');
        expect(area.items.get(STORE_KEY)).toBe(original);
        expect(old.readings).toMatchObject([{ providerId: 'v2' }]);
        return mapReadings(old, { providerId: 'builtin' });
      },
    ];
    const { mode, notice, readings } = openStore(() => area, { migrations }).getSnapshot();
    expect({ mode, notice, readings }).toEqual({
      mode: 'normal',
      notice: null,
      readings: [threeCardReading('old')],
    });
    expect(savedIn(area)).toEqual({ schemaVersion: 3, dailyDraws: [], readings });

    openStore(() => area, { migrations });
    expect(calls).toEqual(['v1→v2', 'v2→v3']);
    expect(backupsIn(area)).toEqual([]);
  });

  test('중간에 예외가 나면 원본을 그대로 두고 메모리 모드가 된다', () => {
    const area = areaWith(original);
    const first = vi.fn<Migration>((old) => mapReadings(old, { providerId: 'v2' }));
    const migrations: Migration[] = [
      first,
      () => {
        throw new Error('이전 실패');
      },
    ];
    const store = openStore(() => area, { migrations });
    expect(store.getSnapshot()).toMatchObject({ mode: 'memory', notice: 'migration-failed' });
    store.drawDaily('builtin');
    expect(store.addReading(threeCardReading('new'))).toBe('memory');
    expect(area.items).toEqual(new Map([[STORE_KEY, original]]));
    expect(first).toHaveBeenCalledTimes(1);
  });
});

describe('상황 9: setItem 실패', () => {
  test('결과는 이 탭에 남고 기존 기록은 그대로이며, 다시 저장할 수 있다', () => {
    const area = areaWith(documentOf({ readings: threeCardReadings(2) }));
    const before = new Map(area.items);
    const store = openStore(() => area);
    area.quota = 0;

    const draw = store.drawDaily('builtin');
    expect(store.addReading(threeCardReading('new'))).toBe('failed');
    expect(area.items).toEqual(before);
    const snapshot = store.getSnapshot();
    expect(snapshot.mode).toBe('normal');
    expect(snapshot.readings).toEqual(threeCardReadings(2));
    expect(snapshot.unsaved.map(({ reading, status }) => [reading.id, status])).toEqual([
      ['new', 'failed'],
      [draw.readingId, 'failed'],
    ]);
    expect(findReading(snapshot, draw.readingId)).toBeDefined();
    // 저장하지 못했어도 같은 날 두 번째 카드를 뽑지 않는다.
    expect(store.drawDaily('builtin')).toEqual(draw);

    area.quota = Infinity;
    expect(store.addReading(threeCardReading('new'))).toBe('saved');
    expect(savedIn(area).dailyDraws).toEqual([draw]);
    expect(idsOf(savedIn(area).readings)).toEqual(['new', 'reading-1', 'reading-0']);
    expect(store.getSnapshot().unsaved.map(({ reading }) => reading.id)).toEqual([draw.readingId]);
  });
});

describe('상황 10: localStorage 접근 자체가 예외', () => {
  test('메모리 모드로 뽑기, 저장, 다시 보기, 지우기가 된다', () => {
    const store = openStore(blockedArea);
    expect(store.getSnapshot()).toMatchObject({ mode: 'memory', notice: 'blocked' });
    const draw = store.drawDaily('builtin');
    expect(store.addReading(threeCardReading('new'))).toBe('memory');
    expect(store.drawDaily('builtin')).toEqual(draw);
    expect(idsOf(store.getSnapshot().readings)).toEqual(['new', draw.readingId]);
    expect(store.deleteReading('new')).toBe(true);
    expect(idsOf(store.getSnapshot().readings)).toEqual([draw.readingId]);
    store.discardOldestBackup();
    expect(store.getSnapshot().mode).toBe('memory');
  });

  test('쓰는 도중에 막혀도 보던 기록이 화면에 남고, 풀리면 다시 기기에 저장한다', () => {
    const area = areaWith(documentOf({ readings: threeCardReadings(2) }));
    let blocked = false;
    const store = openStore(() => (blocked ? blockedArea() : area));
    blocked = true;
    const draw = store.drawDaily('builtin');
    expect(store.getSnapshot().mode).toBe('memory');
    expect(idsOf(store.getSnapshot().readings)).toEqual([
      draw.readingId,
      'reading-1',
      'reading-0',
    ]);

    blocked = false;
    expect(store.addReading(threeCardReading('new'))).toBe('saved');
    expect(store.getSnapshot()).toMatchObject({ mode: 'normal', notice: null });
    expect(savedIn(area).dailyDraws).toEqual([draw]);
  });
});

describe('상황 11: 다른 탭이 변경', () => {
  const storageEvent = () => window.dispatchEvent(new StorageEvent('storage', { key: STORE_KEY }));

  test('storage 이벤트로 다시 읽고 구독자에게 알린다. 구독을 끊으면 더 듣지 않는다', () => {
    const area = fakeArea();
    const [store, other] = [openStore(() => area), openStore(() => area)];
    const listener = vi.fn();
    const unsubscribe = store.subscribe(listener);
    storageEvent();
    expect(listener).not.toHaveBeenCalled();

    other.addReading(threeCardReading('theirs'));
    storageEvent();
    expect(listener).toHaveBeenCalledTimes(1);
    expect(idsOf(store.getSnapshot().readings)).toEqual(['theirs']);

    unsubscribe();
    other.addReading(threeCardReading('later'));
    storageEvent();
    expect(listener).toHaveBeenCalledTimes(1);
    // 다시 구독하면 그사이 바뀐 것을 따라잡는다.
    store.subscribe(listener)();
    expect(idsOf(store.getSnapshot().readings)).toEqual(['later', 'theirs']);
  });

  test('이벤트를 받기 전이어도 쓰기는 다시 읽은 값 위에 적용된다', () => {
    const area = fakeArea();
    const [store, other] = [openStore(() => area), openStore(() => area)];
    other.addReading(threeCardReading('theirs'));
    store.addReading(threeCardReading('mine'));
    expect(idsOf(savedIn(area).readings)).toEqual(['mine', 'theirs']);
  });

  test('다른 탭이 더 높은 버전으로 바꿨으면 그때부터 원본을 건드리지 않는다', () => {
    const area = fakeArea();
    const store = openStore(() => area);
    store.addReading(threeCardReading('mine'));
    area.items.set(STORE_KEY, documentOf({}, 2));
    expect(store.addReading(threeCardReading('late'))).toBe('memory');
    expect(store.getSnapshot().mode).toBe('read-only');
    expect(area.items.get(STORE_KEY)).toBe(documentOf({}, 2));
  });

  test('저장하지 못한 오늘의 카드가 있을 때 다른 탭이 같은 날짜로 저장했으면 저장된 카드가 남는다', () => {
    const area = fakeArea();
    const [store, other] = [openStore(() => area), openStore(() => area)];
    area.quota = 0;
    store.drawDaily('builtin');
    area.quota = Infinity;
    const draw = other.drawDaily('builtin');
    expect(store.drawDaily('builtin')).toEqual(draw);
    store.addReading(threeCardReading('new'));
    expect(savedIn(area).dailyDraws).toEqual([draw]);
  });
});

test('200자 질문이 든 기록 2,000건과 dailyDraws 60건은 1,200,000자 이하', () => {
  const area = areaWith(
    documentOf({
      dailyDraws: Array.from({ length: 60 }, (_, index) => ({
        ...dailyDraw(new Date(Date.UTC(2026, 9, 1 + index)).toISOString().slice(0, 10), 77),
        readingId: String(index).padStart(32, '0'),
      })),
      readings: threeCardReadings(1999, '가'.repeat(200)).map((reading, index) => ({
        ...reading,
        id: String(index).padStart(32, '0'),
      })),
    }),
  );
  const newest = threeCardReading('f'.repeat(32), '가'.repeat(200));
  expect(openStore(() => area).addReading(newest)).toBe('saved');

  const saved = savedIn(area);
  expect([saved.dailyDraws.length, saved.readings.length]).toEqual([60, 2000]);
  const { length } = area.items.get(STORE_KEY)!;
  expect(length).toBeGreaterThan(1_100_000);
  expect(length).toBeLessThanOrEqual(1_200_000);
});

describe('설치된 앱의 저장 보호 요청', () => {
  const persist = vi.fn(() => Promise.reject(new Error('거절')));
  const run = (standalone: boolean) => {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: standalone && query === '(display-mode: standalone)',
    }));
    vi.stubGlobal('navigator', { storage: { persist } });
    persist.mockClear();
  };
  afterEach(() => vi.unstubAllGlobals());

  test('첫 저장이 성공했을 때 한 번만 요청한다', () => {
    run(true);
    const area = fakeArea();
    const store = openStore(() => area);
    area.quota = 0;
    store.addReading(threeCardReading('failed'));
    expect(persist).not.toHaveBeenCalled();
    area.quota = Infinity;
    store.addReading(threeCardReading('first'));
    store.addReading(threeCardReading('second'));
    expect(persist).toHaveBeenCalledTimes(1);
  });

  test('브라우저에서 열었을 때는 요청하지 않는다', () => {
    run(false);
    const area = fakeArea();
    openStore(() => area).addReading(threeCardReading('first'));
    expect(persist).not.toHaveBeenCalled();
  });
});

test('따로 넘기지 않으면 브라우저의 localStorage와 시계와 난수를 쓴다', () => {
  localStorage.clear();
  const draw = createStore().drawDaily('builtin');
  expect(JSON.parse(localStorage.getItem(STORE_KEY)!).dailyDraws).toEqual([draw]);
  expect(createStore().drawDaily('builtin')).toEqual(draw);
  localStorage.clear();
});
