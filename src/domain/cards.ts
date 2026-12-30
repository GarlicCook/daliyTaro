export type Suit = 'wands' | 'cups' | 'swords' | 'pentacles';

/** 'major-00'..'major-21', 'wands-01'..'wands-14' 형식. CARDS에 있는 78개만 유효하다. */
export type CardId = string;

export interface CardMeta {
  id: CardId;
  nameKo: string;
  nameEn: string;
  arcana: 'major' | 'minor';
  suit: Suit | null;
  /** 메이저는 0~21, 마이너는 1~14(11 시종, 12 기사, 13 여왕, 14 왕) */
  rank: number;
}

// 0번부터 번호 순서. 1909년 판본을 따라 8번이 힘, 11번이 정의다.
const MAJOR = [
  ['바보', 'The Fool'],
  ['마법사', 'The Magician'],
  ['여사제', 'The High Priestess'],
  ['여황제', 'The Empress'],
  ['황제', 'The Emperor'],
  ['교황', 'The Hierophant'],
  ['연인', 'The Lovers'],
  ['전차', 'The Chariot'],
  ['힘', 'Strength'],
  ['은둔자', 'The Hermit'],
  ['운명의 수레바퀴', 'Wheel of Fortune'],
  ['정의', 'Justice'],
  ['매달린 사람', 'The Hanged Man'],
  ['죽음', 'Death'],
  ['절제', 'Temperance'],
  ['악마', 'The Devil'],
  ['탑', 'The Tower'],
  ['별', 'The Star'],
  ['달', 'The Moon'],
  ['태양', 'The Sun'],
  ['심판', 'Judgement'],
  ['세계', 'The World'],
] as const;

const SUITS = [
  ['wands', '완드', 'Wands'],
  ['cups', '컵', 'Cups'],
  ['swords', '소드', 'Swords'],
  ['pentacles', '펜타클', 'Pentacles'],
] as const;

const RANKS = [
  ['에이스', 'Ace'],
  ['2', 'Two'],
  ['3', 'Three'],
  ['4', 'Four'],
  ['5', 'Five'],
  ['6', 'Six'],
  ['7', 'Seven'],
  ['8', 'Eight'],
  ['9', 'Nine'],
  ['10', 'Ten'],
  ['시종', 'Page'],
  ['기사', 'Knight'],
  ['여왕', 'Queen'],
  ['왕', 'King'],
] as const;

const cardId = (group: 'major' | Suit, rank: number): CardId =>
  `${group}-${String(rank).padStart(2, '0')}`;

/** 메이저 0~21번, 이어서 완드, 컵, 소드, 펜타클의 1~14번 순서 */
export const CARDS: readonly CardMeta[] = [
  ...MAJOR.map(
    ([nameKo, nameEn], rank): CardMeta => ({
      id: cardId('major', rank),
      nameKo,
      nameEn,
      arcana: 'major',
      suit: null,
      rank,
    }),
  ),
  ...SUITS.flatMap(([suit, suitKo, suitEn]) =>
    RANKS.map(
      ([rankKo, rankEn], index): CardMeta => ({
        id: cardId(suit, index + 1),
        nameKo: `${suitKo} ${rankKo}`,
        nameEn: `${rankEn} of ${suitEn}`,
        arcana: 'minor',
        suit,
        rank: index + 1,
      }),
    ),
  ),
];

const cardsById = new Map(CARDS.map((card) => [card.id, card]));

/** 78개에 없는 id면 undefined */
export function getCard(id: string): CardMeta | undefined {
  return cardsById.get(id);
}
