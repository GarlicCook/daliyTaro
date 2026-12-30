import { CARDS, type CardId } from './cards.ts';
import type { RandomSource } from './random.ts';

export interface DeckCard {
  cardId: CardId;
  reversed: boolean;
}

/** 카드마다 방향을 정한 78장 한 벌을 Fisher–Yates로 섞는다. 한 벌 안에는 같은 카드가 없다. */
export function shuffleDeck(random: RandomSource): DeckCard[] {
  const deck = CARDS.map(({ id }) => ({ cardId: id, reversed: random.nextInt(2) === 1 }));
  for (let last = deck.length - 1; last > 0; last--) {
    const pick = random.nextInt(last + 1);
    [deck[last], deck[pick]] = [deck[pick]!, deck[last]!];
  }
  return deck;
}
