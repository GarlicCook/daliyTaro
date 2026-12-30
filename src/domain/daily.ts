import type { DeckCard } from './deck.ts';

export interface DailyDraw {
  dateKey: string;
  card: DeckCard;
  /** ISO UTC. 잘못 맞춰진 시계에서 나온 값일 수 있어 판정이나 정리에 쓰지 않는다. */
  drawnAt: string;
  readingId: string;
}

const DAILY_DRAWS_MAX = 60;

/** 하루 1장 규칙. 오늘 날짜로 이미 뽑은 카드를 돌려주고, null이면 새로 뽑을 수 있다. */
export function decideDaily(
  todayKey: string,
  dailyDraws: readonly DailyDraw[],
): DailyDraw | null {
  return dailyDraws.find((draw) => draw.dateKey === todayKey) ?? null;
}

/** decideDaily가 null을 돌려준 날짜의 카드를 끝에 넣고, 넣은 순서로 마지막 60건만 남긴다. */
export function appendDailyDraw(
  dailyDraws: readonly DailyDraw[],
  draw: DailyDraw,
): DailyDraw[] {
  return [...dailyDraws, draw].slice(-DAILY_DRAWS_MAX);
}
