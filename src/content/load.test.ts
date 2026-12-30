import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { CARDS } from '../domain/cards.ts';
import { fakeFile, FILE_NAMES, fileNameOf } from './fixtures.ts';

type Load = typeof import('./load.ts');
type Answer = () => Response | Promise<Response>;

let load: Load;
/** 파일마다 정한 응답. 없으면 올바른 내용을 준다. */
let answers: Record<string, Answer>;
const fetchMock = vi.fn((url: unknown) => {
  const name = fileNameOf(url);
  return Promise.resolve().then(answers[name] ?? (() => Response.json(fakeFile(name))));
});
const requested = () => fetchMock.mock.calls.map(([url]) => fileNameOf(url)).sort();
const everyFile = [...FILE_NAMES].sort();

beforeEach(async () => {
  answers = {};
  fetchMock.mockClear();
  vi.stubGlobal('fetch', fetchMock);
  // 받은 파일은 모듈이 기억하므로 시험마다 새로 불러온다.
  vi.resetModules();
  load = await import('./load.ts');
});
afterEach(() => vi.unstubAllGlobals());

const failureOf = (promise: Promise<unknown>) =>
  promise.then(
    () => expect.unreachable('실패해야 한다'),
    (error: unknown) => error,
  );

test('파일 5개를 합쳐 78장의 14칸을 돌려준다', async () => {
  const content = await load.loadContent();
  expect(Object.keys(content).sort()).toEqual(CARDS.map(({ id }) => id).sort());
  const slots = Object.values(content).flatMap(({ upright, reversed }) =>
    [upright, reversed].flatMap(({ general, topics, positions }) => [
      general,
      ...Object.values(topics),
      ...Object.values(positions),
    ]),
  );
  expect(new Set(slots).size).toBe(78 * 14);
  expect(content['cups-07']!.reversed.positions.past).toBe('cups-07.reversed.past');
  expect(requested()).toEqual(everyFile);
});

test('한 번 받은 파일은 다시 요청하지 않는다', async () => {
  await load.loadContent();
  await load.loadContent();
  expect(requested()).toEqual(everyFile);
});

test('한 파일이 실패하면 다시 시도할 때 그 파일만 요청한다', async () => {
  answers.swords = () => Promise.reject(new TypeError('Failed to fetch'));
  expect(await failureOf(load.loadContent())).toBeInstanceOf(load.ContentError);

  fetchMock.mockClear();
  answers = {};
  expect(Object.keys(await load.loadContent())).toHaveLength(78);
  expect(requested()).toEqual(['swords']);
});

test('동시에 불러도 파일마다 요청은 1건이고, 한쪽을 취소해도 다른 쪽은 결과를 받는다', async () => {
  let respond!: () => void;
  const waiting = new Promise<void>((resolve) => (respond = resolve));
  answers.major = () => waiting.then(() => Response.json(fakeFile('major')));

  const controller = new AbortController();
  const cancelled = failureOf(load.loadContent(controller.signal));
  const other = load.loadContent(new AbortController().signal);
  controller.abort();
  expect(await cancelled).toBe(controller.signal.reason);

  respond();
  expect(Object.keys(await other)).toHaveLength(78);
  expect(requested()).toEqual(everyFile);
});

test('이미 취소된 signal이면 요청하지 않는다', async () => {
  const signal = AbortSignal.abort();
  expect(await failureOf(load.loadContent(signal))).toBe(signal.reason);
  expect(requested()).toEqual([]);
});

test('카드를 정해 부르면 그 카드가 있는 파일만 요청하고, 다른 파일의 문제로 실패하지 않는다', async () => {
  answers.cups = () => new Response(null, { status: 404 });
  const content = await load.loadContent(undefined, ['major-10', 'major-00', 'wands-14']);
  expect(content['wands-14']!.upright.general).toBe('wands-14.upright.general');
  expect(requested()).toEqual(['major', 'wands']);
});

describe('실패의 종류', () => {
  const withChange = (change: (file: Record<string, unknown>) => void): Answer => () => {
    const file: Record<string, unknown> = structuredClone(fakeFile('cups'));
    change(file);
    return Response.json(file);
  };
  const cut = () =>
    new Response(
      new ReadableStream({
        start: (controller) => controller.enqueue(new TextEncoder().encode('{"cups-01":')),
        pull: (controller) => controller.error(new TypeError('network error')),
      }),
    );

  test.each<[string, 'retry' | 'reload', Answer]>([
    ['네트워크 오류', 'retry', () => Promise.reject(new TypeError('Failed to fetch'))],
    ['받는 도중에 끊김', 'retry', cut],
    ['500', 'retry', () => new Response('error', { status: 500 })],
    ['503', 'retry', () => Response.json(fakeFile('cups'), { status: 503 })],
    ['404', 'reload', () => new Response(null, { status: 404 })],
    [
      '200으로 온 HTML',
      'reload',
      () => new Response('<!doctype html>', { headers: { 'content-type': 'text/html' } }),
    ],
    ['빈 객체', 'reload', () => Response.json({})],
    ['null', 'reload', () => Response.json(null)],
    ['배열', 'reload', () => Response.json([])],
    ['빠진 카드', 'reload', withChange((file) => delete file['cups-14'])],
    ['문자열인 카드', 'reload', withChange((file) => (file['cups-01'] = '컵 에이스'))],
    [
      '빠진 칸',
      'reload',
      withChange((file) => {
        const card = file['cups-08'] as { reversed: { topics: { money?: string } } };
        delete card.reversed.topics.money;
      }),
    ],
    [
      '빈 칸',
      'reload',
      withChange((file) => {
        const card = file['cups-08'] as { upright: { positions: { future: string } } };
        card.upright.positions.future = ' ';
      }),
    ],
  ])('%s: %s', async (_name, recovery, answer) => {
    answers.cups = answer;
    const error = await failureOf(load.loadContent());
    expect(error).toBeInstanceOf(load.ContentError);
    expect(error).toMatchObject({ recovery });
  });
});

describe('미리 받기', () => {
  test('한가할 때 5개를 모두 받아 두고, 화면은 같은 요청을 쓴다', async () => {
    let whenIdle!: () => void;
    vi.stubGlobal('requestIdleCallback', (callback: () => void) => (whenIdle = callback));
    load.preloadContent();
    expect(requested()).toEqual([]);

    whenIdle();
    await load.loadContent();
    expect(requested()).toEqual(everyFile);
  });

  // 처리하지 않은 거부가 있으면 Vitest가 실행을 실패로 끝낸다.
  test('requestIdleCallback이 없어도 받고, 실패는 조용히 지나간다', async () => {
    answers.major = () => new Response(null, { status: 404 });
    load.preloadContent();
    await vi.waitFor(() => expect(requested()).toEqual(everyFile));
    expect(await failureOf(load.loadContent())).toMatchObject({ recovery: 'reload' });
  });
});
