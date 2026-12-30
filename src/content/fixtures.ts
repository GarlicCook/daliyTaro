// 테스트에서만 쓴다.
import { type CardId, CARDS } from '../domain/cards.ts';
import type { CardText, Content, OrientationText } from './load.ts';

export const FILE_NAMES = ['major', 'wands', 'cups', 'swords', 'pentacles'] as const;

/** 칸마다 '<카드>.<방향>.<칸>'이 적힌 카드. 다른 칸과 바뀌면 드러난다. */
function fakeCard(id: CardId): CardText {
  const orientation = (name: string): OrientationText => ({
    general: `${id}.${name}.general`,
    topics: {
      love: `${id}.${name}.love`,
      work: `${id}.${name}.work`,
      money: `${id}.${name}.money`,
    },
    positions: {
      past: `${id}.${name}.past`,
      present: `${id}.${name}.present`,
      future: `${id}.${name}.future`,
    },
  });
  return { upright: orientation('upright'), reversed: orientation('reversed') };
}

/** content/ko의 파일 하나와 모양이 같은 가짜 해석 */
export const fakeFile = (name: string): Content =>
  Object.fromEntries(
    CARDS.filter(({ id }) => id.startsWith(`${name}-`)).map(({ id }) => [id, fakeCard(id)]),
  );

/** 요청한 주소의 파일 이름(확장자 없음) */
export const fileNameOf = (url: unknown): string => /(\w+)\.json/.exec(String(url))![1]!;
