import type { Page } from '@playwright/test';
import { type DeckCard, shuffleDeck } from '../src/domain/deck.ts';
import { seededRandom } from '../src/domain/fixtures.ts';
import { createRandomSource } from '../src/domain/random.ts';

/**
 * 열려 있는 화면의 다음 뽑기에서 나올 한 벌을 정하고 그 한 벌을 돌려준다. 앱의 섞기 코드로 isWanted에 맞는
 * 난수를 찾아 화면의 crypto에 넣으므로 섞는 방식이 바뀌어도 그대로 쓸 수 있다. 뽑을 때마다 새로 부른다.
 */
export async function fixDeck(
  page: Page,
  isWanted: (deck: DeckCard[]) => boolean,
): Promise<DeckCard[]> {
  let numbers: number[];
  let deck: DeckCard[];
  let seed = 0;
  do {
    const random = seededRandom((seed += 1));
    numbers = Array.from({ length: 500 }, () => random.nextInt(2 ** 32));
    let used = 0;
    deck = shuffleDeck(createRandomSource(() => numbers[used++]!));
  } while (!isWanted(deck));

  await page.evaluate((values) => {
    let used = 0;
    const fake = (array: Uint32Array) => array.map(() => values[used++]!);
    crypto.getRandomValues = ((array: Uint32Array) => {
      array.set(fake(array));
      return array;
    }) as typeof crypto.getRandomValues;
  }, numbers);
  return deck;
}
