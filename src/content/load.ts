import cupsUrl from '../../content/ko/cups.json?url';
import majorUrl from '../../content/ko/major.json?url';
import pentaclesUrl from '../../content/ko/pentacles.json?url';
import swordsUrl from '../../content/ko/swords.json?url';
import wandsUrl from '../../content/ko/wands.json?url';
import { type CardId, type CardMeta, CARDS } from '../domain/cards.ts';
import { type Position, POSITIONS, type Topic, TOPICS } from '../domain/reading.ts';
import { parseJson } from '../parseJson.ts';

export interface OrientationText {
  general: string;
  topics: Record<Topic, string>;
  positions: Record<Position, string>;
}

export interface CardText {
  upright: OrientationText;
  reversed: OrientationText;
}

export type Content = Record<CardId, CardText>;

const URLS = {
  major: majorUrl,
  wands: wandsUrl,
  cups: cupsUrl,
  swords: swordsUrl,
  pentacles: pentaclesUrl,
};
type FileName = keyof typeof URLS;
const FILES = Object.keys(URLS) as FileName[];

const fileOf = ({ suit }: CardMeta): FileName => suit ?? 'major';

/**
 * - retry: 연결이나 서버 문제라 다시 요청하면 풀릴 수 있음
 * - reload: 새 버전이 올라와 이 화면이 아는 파일이 사라졌음. 앱을 새로 열어야 풀림
 */
export type Recovery = 'retry' | 'reload';

export class ContentError extends Error {
  override name = 'ContentError';
  readonly recovery: Recovery;

  constructor(recovery: Recovery, message: string, options?: ErrorOptions) {
    super(message, options);
    this.recovery = recovery;
  }
}

/** 받는 중이거나 받은 파일. 실패한 것은 지우므로 다시 부르면 그 파일만 새로 요청한다. */
const requests = new Map<FileName, Promise<Content>>();

function requestFile(file: FileName): Promise<Content> {
  let request = requests.get(file);
  if (!request) {
    request = fetchFile(file);
    requests.set(file, request);
    request.catch(() => requests.delete(file));
  }
  return request;
}

async function fetchFile(file: FileName): Promise<Content> {
  let status: number;
  let body: string;
  try {
    const response = await fetch(URLS[file]);
    status = response.status;
    body = await response.text();
  } catch (cause) {
    throw new ContentError('retry', `${file}.json을 받지 못함`, { cause });
  }
  if (status >= 500) throw new ContentError('retry', `${file}.json 응답 ${status}`);

  // 없는 파일에 index.html과 200을 돌려주는 호스트가 있어, 404가 아니어도 내용까지 확인한다.
  const content = status === 200 ? parseJson(body) : undefined;
  if (!isContentOf(file, content)) {
    throw new ContentError('reload', `${file}.json이 없거나 모양이 다름(응답 ${status})`);
  }
  return content;
}

function isContentOf(file: FileName, value: unknown): value is Content {
  return CARDS.filter((card) => fileOf(card) === file).every(({ id }) => {
    const card = property(value, id);
    return ['upright', 'reversed'].every((orientation) => {
      const text = property(card, orientation);
      return [
        property(text, 'general'),
        ...TOPICS.map((topic) => property(property(text, 'topics'), topic)),
        ...POSITIONS.map((position) => property(property(text, 'positions'), position)),
      ].every((slot) => typeof slot === 'string' && slot.trim() !== '');
    });
  });
}

const property = (value: unknown, key: string): unknown =>
  typeof value === 'object' && value !== null ? (value as Record<string, unknown>)[key] : undefined;

/**
 * 해석을 받는다. 아직 없는 파일만 요청하고, 동시에 부른 쪽은 파일마다 요청 하나를 함께 기다린다.
 * signal은 이 호출의 기다림만 끝낸다. 실패하면 ContentError를 던진다.
 * cardIds를 주면 그 카드가 있는 파일만 받아, 쓰지 않는 파일의 문제로 실패하지 않는다.
 */
export async function loadContent(
  signal?: AbortSignal,
  cardIds?: readonly CardId[],
): Promise<Content> {
  signal?.throwIfAborted();
  const files = cardIds
    ? new Set(CARDS.filter(({ id }) => cardIds.includes(id)).map(fileOf))
    : FILES;
  const aborted = new Promise<never>((_, reject) => {
    signal?.addEventListener('abort', () => reject(signal.reason), { once: true });
  });
  const contents = await Promise.race([aborted, Promise.all([...files].map(requestFile))]);
  return Object.assign({}, ...contents) as Content;
}

/** 첫 화면을 그린 뒤 한가할 때 미리 받는다. 실패해도 알리지 않고, 필요한 화면이 다시 요청한다. */
export function preloadContent() {
  const load = () => void loadContent().catch(() => {});
  // Safari에는 requestIdleCallback이 없다.
  if ('requestIdleCallback' in window) window.requestIdleCallback(load);
  else setTimeout(load);
}
