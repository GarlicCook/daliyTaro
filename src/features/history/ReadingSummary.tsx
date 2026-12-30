import { getCard } from '../../domain/cards.ts';
import { POSITIONS, type Reading } from '../../domain/reading.ts';
import { formatDate } from '../../ui/formatDate.ts';
import { TITLES, titleOf } from '../../ui/titles.ts';
import styles from './ReadingSummary.module.css';

/** 기록 하나를 알아볼 수 있는 날짜, 종류, 질문, 카드 이름. 링크 안에도 넣으므로 span만 쓴다. */
export function ReadingSummary({ reading }: { reading: Reading }) {
  const { kind, dateKey, question, cards } = reading;
  return (
    <span className={styles.summary}>
      <span className={styles.heading}>
        <span>{formatDate(dateKey)}</span>{' '}
        <span>{kind === 'daily' ? TITLES.daily : TITLES.spread}</span>
      </span>{' '}
      {question !== null && <span className={styles.question}>{question}</span>}{' '}
      <span className={styles.cards}>
        {cards
          .toSorted((a, b) => POSITIONS.indexOf(a.position!) - POSITIONS.indexOf(b.position!))
          .map(({ cardId, reversed, position }) => (
            <span key={cardId}>
              {position && <span className={styles.position}>{TITLES[position]}</span>}{' '}
              <span className={styles.name}>{titleOf(getCard(cardId)!)}</span>
              {reversed && ', 역방향'}{' '}
            </span>
          ))}
      </span>
    </span>
  );
}
