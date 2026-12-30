// 테스트에서만 쓴다.
import { CARDS } from '../domain/cards.ts';
import type { DailyDraw } from '../domain/daily.ts';
import type { Reading } from '../domain/reading.ts';
import type { StorageArea } from './schema.ts';

export interface FakeArea extends StorageArea {
  /** 저장된 키와 값 */
  items: Map<string, string>;
  /** 키마다 센 값의 글자 수 합계가 이보다 커지면 setItem이 실패한다. */
  quota: number;
}

/** localStorage나 sessionStorage 하나를 흉내 낸다. 저장소 여럿에 넘기면 같은 출처의 여러 탭이 된다. */
export function fakeArea(initial: Record<string, string> = {}): FakeArea {
  const items = new Map(Object.entries(initial));
  return {
    items,
    quota: Infinity,
    get length() {
      return items.size;
    },
    key: (index) => [...items.keys()][index] ?? null,
    getItem: (key) => items.get(key) ?? null,
    setItem(key, value) {
      let used = value.length;
      for (const [other, saved] of items) if (other !== key) used += saved.length;
      if (used > this.quota) throw new DOMException('용량 초과', 'QuotaExceededError');
      items.set(key, value);
    },
    removeItem: (key) => void items.delete(key),
  };
}

/** 접근만 해도 예외가 나는 저장 공간 */
export const blockedArea = (): StorageArea => {
  throw new DOMException('접근 거부', 'SecurityError');
};

export function threeCardReading(id: string, question = '이직해도 될까요?'): Reading {
  return {
    id,
    kind: 'three-card',
    createdAt: '2026-12-25T03:00:00.000Z',
    dateKey: '2026-12-25',
    question,
    cards: [
      { cardId: 'pentacles-12', reversed: false, position: 'past' },
      { cardId: 'pentacles-13', reversed: false, position: 'present' },
      { cardId: 'pentacles-14', reversed: false, position: 'future' },
    ],
    providerId: 'builtin',
  };
}

/** 최신순 count건. 가장 오래된 것의 id는 reading-0 */
export const threeCardReadings = (count: number, question?: string): Reading[] =>
  Array.from({ length: count }, (_, index) =>
    threeCardReading(`reading-${count - 1 - index}`, question),
  );

export function dailyDraw(dateKey: string, cardIndex = 0): DailyDraw {
  return {
    dateKey,
    card: { cardId: CARDS[cardIndex]!.id, reversed: false },
    drawnAt: `${dateKey}T03:00:00.000Z`,
    readingId: `daily-${dateKey}`,
  };
}
