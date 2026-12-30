import { shuffleDeck } from '../../domain/deck.ts';
import type { RandomSource } from '../../domain/random.ts';
import { type DrawnCard, type Position, POSITIONS } from '../../domain/reading.ts';
import type { SpreadDraft } from '../../storage/draft.ts';

type Picks = SpreadDraft['picks'];

/** 고르기를 시작한다. 78자리의 카드와 방향을 이때 모두 정하므로, 사용자가 누르는 자리가 결과를 정한다. */
export const startDraft = (question: string, random: RandomSource): SpreadDraft => ({
  question,
  deck: shuffleDeck(random),
  picks: { past: null, present: null, future: null },
});

/** 덱의 place번째 카드가 놓인 자리. null을 넘기면 가장 앞의 빈자리 */
export const positionOf = (picks: Picks, place: number | null): Position | undefined =>
  POSITIONS.find((position) => picks[position] === place);

/** 덱의 카드 하나를 누른 뒤의 초안. 놓았던 카드면 빼고, 새 카드인데 빈자리가 없으면 아무것도 바꾸지 않는다. */
export function togglePick(draft: SpreadDraft, place: number): SpreadDraft {
  const placed = positionOf(draft.picks, place);
  const position = placed ?? positionOf(draft.picks, null);
  if (!position) return draft;
  return { ...draft, picks: { ...draft.picks, [position]: placed ? null : place } };
}

/** 지금까지 놓은 카드, 과거부터 */
export const pickedCards = ({ deck, picks }: SpreadDraft): DrawnCard[] =>
  POSITIONS.flatMap((position) => {
    const place = picks[position];
    return place === null ? [] : [{ ...deck[place]!, position }];
  });
