import { dateKey } from './clock.ts';
import type { DeckCard } from './deck.ts';
import { newId, type RandomSource } from './random.ts';

export const POSITIONS = ['past', 'present', 'future'] as const;
export type Position = (typeof POSITIONS)[number];

export const TOPICS = ['love', 'work', 'money'] as const;
export type Topic = (typeof TOPICS)[number];

export interface DrawnCard extends DeckCard {
  /** 오늘의 카드는 null */
  position: Position | null;
}

export interface Reading {
  id: string;
  kind: 'daily' | 'three-card';
  /** ISO UTC */
  createdAt: string;
  dateKey: string;
  /** 오늘의 카드는 null */
  question: string | null;
  cards: DrawnCard[];
  providerId: string;
}

/** 입력칸의 maxlength와 같은 방식(UTF-16 단위)으로 센다. */
export const QUESTION_MAX_LENGTH = 200;

/** 공백, 제어 문자, 폭 없는 글자(U+200B, 한글 채움 문자 등)가 아닌 것 */
const VISIBLE = /[^\s\p{Cc}\p{Default_Ignorable_Code_Point}]/u;

/** 앞뒤 공백을 뺀 질문. 보이는 글자가 없거나 200자를 넘으면 null */
export function normalizeQuestion(input: string): string | null {
  const question = input.trim();
  return VISIBLE.test(question) && question.length <= QUESTION_MAX_LENGTH ? question : null;
}

/** now는 뽑기를 누른 순간. 카드를 뒤집는 동안 자정이 지나도 기록의 날짜는 누른 날이다. */
export function createReading(
  content: Pick<Reading, 'kind' | 'question' | 'cards' | 'providerId'>,
  now: Date,
  random: RandomSource,
): Reading {
  return { ...content, id: newId(random), createdAt: now.toISOString(), dateKey: dateKey(now) };
}
