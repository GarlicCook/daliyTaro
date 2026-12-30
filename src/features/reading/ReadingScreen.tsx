import { useEffect, useState } from 'react';
import { Link } from 'wouter';
import { getCard } from '../../domain/cards.ts';
import type { DrawnCard } from '../../domain/reading.ts';
import { getProvider } from '../../interpretation/registry.ts';
import { findReading, type Store } from '../../storage/store.ts';
import { Title } from '../../ui/components/Title.tsx';
import { UnsavedNotice } from '../../ui/components/UnsavedNotice.tsx';
import { formatDate } from '../../ui/formatDate.ts';
import { TITLES } from '../../ui/titles.ts';
import { useStore } from '../../ui/useStore.ts';
import styles from './ReadingScreen.module.css';
import { ReadingView } from './ReadingView.tsx';

/** 방금 만든 리딩으로 갈 때 넘기는 history.state. 이때만 카드를 뒤집으며 연다. */
export const JUST_MADE = { justMade: true };

const isJustMade = () => (history.state as Partial<typeof JUST_MADE> | null)?.justMade === true;

/** 세 장이 모두 뒤집힐 때까지 걸리는 시간. ReadingView.module.css의 360ms + 520ms */
const FLIP_MS = 880;

/** 저장된 기록 하나. 지운 기록이면 안내를 보여 준다. 다른 기록으로 바뀌면 새로 그리도록 key에 id를 넘긴다. */
export function ReadingScreen({ store, id }: { store: Store; id: string }) {
  const reading = findReading(useStore(store), id);
  const [isNew] = useState(isJustMade);
  const [isRevealed, setIsRevealed] = useState(false);

  useEffect(() => {
    if (!isNew) return;
    // history.state는 새로고침이나 뒤로 가기에도 남으므로 한 번 쓰고 지운다.
    history.replaceState(null, '');
    const timer = setTimeout(() => setIsRevealed(true), FLIP_MS);
    return () => clearTimeout(timer);
  }, [isNew]);

  return (
    <>
      <Title of={TITLES.reading} />
      <p className="visually-hidden" aria-live="polite">
        {isRevealed && reading && describe(reading.cards)}
      </p>
      {reading ? (
        <>
          <p className={styles.date}>{formatDate(reading.dateKey)}</p>
          <ReadingView
            reading={reading}
            provider={getProvider(reading.providerId)}
            flip={isNew}
            notice={<UnsavedNotice store={store} readingId={id} />}
          />
        </>
      ) : (
        <div className={styles.missing}>
          <p>
            이 기록을 찾을 수 없어요. 지웠거나, 저장하지 않았거나, 다른 기기에서 만든 기록일 수
            있어요.
          </p>
          <Link href="/history" className="button primary">
            기록으로 가기
          </Link>
        </div>
      )}
    </>
  );
}

const describe = (cards: DrawnCard[]) =>
  cards
    .map(({ cardId, reversed, position }) => {
      const orientation = reversed ? '역방향' : '정방향';
      return `${TITLES[position!]}는 ${getCard(cardId)!.nameKo}, ${orientation}`;
    })
    .join('. ');
