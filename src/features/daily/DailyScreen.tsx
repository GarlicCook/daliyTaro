import { useState } from 'react';
import { getCard } from '../../domain/cards.ts';
import { type DailyDraw, decideDaily } from '../../domain/daily.ts';
import type { DeckCard } from '../../domain/deck.ts';
import { DEFAULT_PROVIDER_ID, getProvider } from '../../interpretation/registry.ts';
import { findReading, type Store } from '../../storage/store.ts';
import { CardBack } from '../../ui/components/CardBack.tsx';
import { InstallNotice } from '../../ui/components/InstallNotice.tsx';
import { Notice } from '../../ui/components/Notice.tsx';
import { Title } from '../../ui/components/Title.tsx';
import { UnsavedNotice } from '../../ui/components/UnsavedNotice.tsx';
import { focusTitle } from '../../ui/focusTitle.ts';
import { formatDate } from '../../ui/formatDate.ts';
import { TITLES } from '../../ui/titles.ts';
import { useStore } from '../../ui/useStore.ts';
import { ReadingView } from '../reading/ReadingView.tsx';
import styles from './DailyScreen.module.css';
import { useToday } from './useToday.ts';

/** 첫 화면. 날짜 하나에 카드 한 장을 뽑는다. */
export function DailyScreen({ store }: { store: Store }) {
  const snapshot = useStore(store);
  const today = useToday();
  const drawnToday = decideDaily(today, snapshot.dailyDraws);
  // 버튼을 누를 때만 바꾼다. 날짜가 바뀌거나 다른 탭이 뽑아도 보고 있던 화면은 그대로 둔다.
  const [shown, setShown] = useState(drawnToday && { draw: drawnToday, isNew: false });

  function show(draw: DailyDraw, isNew: boolean) {
    setShown({ draw, isNew });
    focusTitle();
  }
  const drawCard = () => show(store.drawDaily(DEFAULT_PROVIDER_ID), true);

  return (
    <>
      <Title of={TITLES.daily} />
      <p className={styles.date}>{formatDate(shown?.draw.dateKey ?? today)}</p>
      <p className="visually-hidden" aria-live="polite">
        {shown && describe(shown.draw.card)}
      </p>
      {shown && shown.draw.dateKey !== today && (
        <div className={styles.dateChanged}>
          <Notice>
            <div className="actions">
              <p>날짜가 바뀌었어요.</p>
              {drawnToday ? (
                <button type="button" className="primary" onClick={() => show(drawnToday, false)}>
                  오늘의 카드 보기
                </button>
              ) : (
                <button type="button" className="primary" onClick={drawCard}>
                  새 카드 뽑기
                </button>
              )}
            </div>
          </Notice>
        </div>
      )}
      {shown ? (
        <ReadingView
          key={shown.draw.readingId}
          reading={{
            kind: 'daily',
            question: null,
            cards: [{ ...shown.draw.card, position: null }],
          }}
          provider={getProvider(
            findReading(snapshot, shown.draw.readingId)?.providerId ?? DEFAULT_PROVIDER_ID,
          )}
          flip={shown.isNew}
          notice={<UnsavedNotice store={store} readingId={shown.draw.readingId} />}
        />
      ) : (
        <div className={styles.undrawn}>
          <button type="button" className={styles.deck} onClick={drawCard}>
            <CardBack />
            <span className="button primary">카드 뽑기</span>
          </button>
          <div className={styles.guide}>
            <p>하루에 한 장만 뽑아요. 날짜가 바뀌면 새로 뽑을 수 있어요.</p>
            {snapshot.readings.length === 0 && (
              <div className={`paper ${styles.install}`}>
                <InstallNotice />
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}

const describe = ({ cardId, reversed }: DeckCard) =>
  `뽑은 카드는 ${getCard(cardId)!.nameKo}, ${reversed ? '역방향' : '정방향'}이에요.`;
