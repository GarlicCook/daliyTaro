import { getCard } from '../domain/cards.ts';
import type { DailyDraw } from '../domain/daily.ts';
import type { DeckCard } from '../domain/deck.ts';
import { normalizeQuestion, POSITIONS, type Reading } from '../domain/reading.ts';

/** localStorage와 sessionStorage에서 쓰는 부분 */
export type StorageArea = Pick<
  Storage,
  'length' | 'key' | 'getItem' | 'setItem' | 'removeItem'
>;

export const STORE_KEY = 'daliytaro:store';
/** 뒤에 백업한 시각(ISO UTC)이 붙는다. 그래서 키 순서가 곧 시간 순서다. */
export const BACKUP_PREFIX = `${STORE_KEY}:corrupt:`;

export const READINGS_MAX = 2000;

/** 저장하는 문서에서 schemaVersion을 뺀 내용. schemaVersion은 쓰는 순간에 붙인다. */
export interface StoreData {
  /** 저장한 순서로 마지막 60건 */
  dailyDraws: readonly DailyDraw[];
  /** 최신순 */
  readings: readonly Reading[];
}

export function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

const isText = (value: unknown) => typeof value === 'string' && value !== '';

// 화면이 날짜로 바꿔 보여 주므로, 날짜로 읽히지 않는 값은 여기서 거른다.
const isTime = (value: unknown) => typeof value === 'string' && !Number.isNaN(Date.parse(value));
const isDateKey = (value: unknown) => isTime(value) && /^\d{4}-\d{2}-\d{2}$/.test(String(value));

export function isDeckCard(value: unknown): value is DeckCard {
  return (
    isObject(value) &&
    typeof value.cardId === 'string' &&
    getCard(value.cardId) !== undefined &&
    typeof value.reversed === 'boolean'
  );
}

function isDailyDraw(value: unknown): value is DailyDraw {
  return (
    isObject(value) &&
    isDateKey(value.dateKey) &&
    isDeckCard(value.card) &&
    isTime(value.drawnAt) &&
    isText(value.readingId)
  );
}

export function isReading(value: unknown): value is Reading {
  if (!isObject(value) || !Array.isArray(value.cards) || !value.cards.every(isDeckCard)) {
    return false;
  }
  const { kind, question } = value;
  const positions = value.cards.map((card: DeckCard & { position?: unknown }) => card.position);
  const isDaily =
    kind === 'daily' && question === null && positions.length === 1 && positions[0] === null;
  const isThreeCard =
    kind === 'three-card' &&
    typeof question === 'string' &&
    normalizeQuestion(question) !== null &&
    positions.length === POSITIONS.length &&
    POSITIONS.every((position) => positions.includes(position));
  return (
    (isDaily || isThreeCard) &&
    isText(value.id) &&
    isTime(value.createdAt) &&
    isDateKey(value.dateKey) &&
    isText(value.providerId)
  );
}

/** 최신 버전 문서에서 올바른 기록만 남긴다. 목록 두 개가 없으면 null */
export function parseData(document: unknown): { data: StoreData; allValid: boolean } | null {
  if (!isObject(document)) return null;
  const { dailyDraws, readings } = document;
  if (!Array.isArray(dailyDraws) || !Array.isArray(readings)) return null;
  const data = { dailyDraws: dailyDraws.filter(isDailyDraw), readings: readings.filter(isReading) };
  return {
    data,
    allValid:
      data.dailyDraws.length === dailyDraws.length && data.readings.length === readings.length,
  };
}
