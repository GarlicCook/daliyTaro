import type { CardMeta } from '../../domain/cards.ts';
import styles from './Card.module.css';

interface CardProps {
  card: CardMeta;
  reversed?: boolean;
  /** 목록처럼 화면 밖에 있을 수 있는 그림은 lazy */
  loading?: 'eager' | 'lazy';
}

/** 카드 앞면. 폭은 부모가 정한다. */
export function Card({ card, reversed = false, loading = 'eager' }: CardProps) {
  return (
    <img
      className={reversed ? `${styles.card} ${styles.reversed}` : styles.card}
      src={`${import.meta.env.BASE_URL}cards/${card.id}.avif`}
      alt={reversed ? `${card.nameKo}, 역방향` : card.nameKo}
      width={560}
      height={960}
      loading={loading}
    />
  );
}
