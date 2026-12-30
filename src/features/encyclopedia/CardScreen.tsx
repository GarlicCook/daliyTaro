import { useState } from 'react';
import { Link } from 'wouter';
import { type CardText, ContentError, loadContent } from '../../content/load.ts';
import { type CardId, type CardMeta, getCard } from '../../domain/cards.ts';
import { POSITIONS, TOPICS } from '../../domain/reading.ts';
import { Card } from '../../ui/components/Card.tsx';
import { Loading, LoadFailure } from '../../ui/components/LoadNotice.tsx';
import { RadioBar } from '../../ui/components/RadioBar.tsx';
import { Passage, SectionTitle, Title } from '../../ui/components/Title.tsx';
import { TITLES } from '../../ui/titles.ts';
import { useRequest } from '../../ui/useRequest.ts';
import styles from './CardScreen.module.css';

const ORIENTATIONS = [
  ['upright', '정방향'],
  ['reversed', '역방향'],
] as const;

async function loadCardText(id: CardId, signal: AbortSignal): Promise<CardText> {
  return (await loadContent(signal, [id]))[id]!;
}

/** 도감의 카드 하나. 다른 카드로 바뀌면 정방향부터 보여 주도록 key에 id를 넘긴다. */
export function CardScreen({ id }: { id: string }) {
  const card = getCard(id);
  return card ? <CardDetail card={card} /> : <MissingCard />;
}

function CardDetail({ card }: { card: CardMeta }) {
  const { state, retry } = useRequest(loadCardText, card.id);
  const [orientation, setOrientation] = useState<keyof CardText>('upright');
  const text = state.status === 'done' ? state.value[orientation] : null;

  return (
    <>
      <div className={styles.names}>
        <Title of={card} />
        <p lang="en">{card.nameEn}</p>
      </div>
      <div className={`${styles.detail} wide`}>
        <div className={styles.picture}>
          <Card card={card} reversed={orientation === 'reversed'} />
        </div>
        <RadioBar
          label="카드 방향"
          options={ORIENTATIONS}
          value={orientation}
          onChange={setOrientation}
          className={styles.orientation}
        />
        <div className={styles.texts}>
          {state.status === 'loading' && <Loading />}
          {state.status === 'failed' && (
            <LoadFailure
              needsReload={
                state.error instanceof ContentError && state.error.recovery === 'reload'
              }
              onRetry={retry}
            />
          )}
          {text && (
            <>
              <div className={`paper ${styles.passages}`}>
                <Passage level="h2" title={TITLES.general}>
                  {text.general}
                </Passage>
                {TOPICS.map((topic) => (
                  <Passage key={topic} level="h2" title={TITLES[topic]}>
                    {text.topics[topic]}
                  </Passage>
                ))}
              </div>
              <section className={`paper ${styles.passages}`}>
                <div>
                  <SectionTitle of={TITLES.spread} />
                  <p>이 카드가 과거, 현재, 미래 자리에 나왔을 때의 뜻이에요.</p>
                </div>
                {POSITIONS.map((position) => (
                  <Passage key={position} level="h3" title={TITLES[position]}>
                    {text.positions[position]}
                  </Passage>
                ))}
              </section>
            </>
          )}
        </div>
      </div>
    </>
  );
}

function MissingCard() {
  return (
    <div className={styles.missing}>
      <Title of={TITLES.notFound} />
      <p>이 주소에 맞는 카드가 없어요. 도감에서 카드 78장을 모두 볼 수 있어요.</p>
      <Link href="/cards" className="button primary">
        도감으로 가기
      </Link>
      <Link href="/" className="link">
        첫 화면으로 가기
      </Link>
    </div>
  );
}
