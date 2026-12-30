import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { FILE_NAMES, fileNameOf } from '../content/fixtures.ts';
import type { Content } from '../content/load.ts';
import { CARDS } from '../domain/cards.ts';
import { type DrawnCard, POSITIONS } from '../domain/reading.ts';
import type { InterpretationProvider } from './types.ts';

const files = Object.fromEntries(
  FILE_NAMES.map((name) => {
    const file = path.join(import.meta.dirname, `../../content/ko/${name}.json`);
    return [name, JSON.parse(readFileSync(file, 'utf8')) as Content];
  }),
);
/** 78장의 원문 */
const written = Object.assign({}, ...Object.values(files)) as Content;

let builtin: InterpretationProvider;
let answer: (name: string) => Response;

beforeEach(async () => {
  answer = (name) => Response.json(files[name]);
  vi.stubGlobal('fetch', async (url: unknown) => answer(fileNameOf(url)));
  vi.resetModules();
  ({ builtin } = await import('./builtin.ts'));
});
afterEach(() => vi.unstubAllGlobals());

const daily = (cards: DrawnCard[]) => builtin.interpret({ kind: 'daily', question: null, cards });

test('78장 모두 두 방향의 풀이가 원문과 같고 summary는 null이다', async () => {
  expect(Object.keys(written)).toHaveLength(78);

  for (const { id: cardId } of CARDS) {
    for (const reversed of [false, true]) {
      const original = written[cardId]![reversed ? 'reversed' : 'upright'];
      expect(await daily([{ cardId, reversed, position: null }])).toEqual({
        providerId: 'builtin',
        summary: null,
        cards: [
          {
            cardId,
            reversed,
            position: null,
            positionText: null,
            general: original.general,
            topics: original.topics,
          },
        ],
      });

      const three = POSITIONS.map((position) => ({ cardId, reversed, position }));
      const { cards } = await builtin.interpret({
        kind: 'three-card',
        question: '이직해도 될까요?',
        cards: three,
      });
      expect(cards.map(({ positionText }) => positionText)).toEqual(
        POSITIONS.map((position) => original.positions[position]),
      );
    }
  }
});

test('파일이 사라졌으면 새로고침 오류, 서버가 잠시 멈췄으면 다시 시도할 오류를 낸다', async () => {
  const { ReloadRequiredError } = await import('./types.ts');
  const failure = () =>
    daily([{ cardId: 'major-00', reversed: false, position: null }]).then(
      () => expect.unreachable('실패해야 한다'),
      (error: unknown) => error,
    );
  answer = () => new Response(null, { status: 503 });
  expect(await failure()).not.toBeInstanceOf(ReloadRequiredError);
  answer = () => new Response(null, { status: 404 });
  expect(await failure()).toBeInstanceOf(ReloadRequiredError);
});

test('취소하면 signal의 이유로 끝난다', async () => {
  const controller = new AbortController();
  const result = builtin.interpret(
    {
      kind: 'daily',
      question: null,
      cards: [{ cardId: 'major-00', reversed: false, position: null }],
    },
    controller.signal,
  );
  controller.abort();
  await expect(result).rejects.toBe(controller.signal.reason);
});
