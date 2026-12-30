import { type ReactNode, useState } from 'react';
import { getCard } from '../../domain/cards.ts';
import { type DrawnCard, POSITIONS, type Topic, TOPICS } from '../../domain/reading.ts';
import {
  type InterpretationProvider,
  type InterpretationRequest,
  ReloadRequiredError,
} from '../../interpretation/types.ts';
import { Card } from '../../ui/components/Card.tsx';
import { CardBack } from '../../ui/components/CardBack.tsx';
import { Loading, LoadFailure } from '../../ui/components/LoadNotice.tsx';
import { NamePlate } from '../../ui/components/NamePlate.tsx';
import { Notice } from '../../ui/components/Notice.tsx';
import { RadioBar } from '../../ui/components/RadioBar.tsx';
import { Passage, SectionTitle } from '../../ui/components/Title.tsx';
import { TITLES } from '../../ui/titles.ts';
import styles from './ReadingView.module.css';
import { useInterpretation } from './useInterpretation.ts';

interface ReadingViewProps {
  /** 저장된 기록을 그대로 넘겨도 된다. */
  reading: InterpretationRequest;
  /** 기록에 적힌 providerId로 찾은 것. 모르는 id라 undefined면 카드와 안내만 보여 준다. */
  provider: InterpretationProvider | undefined;
  onReload?: () => void;
  /** 방금 뽑은 카드면 뒷면에서 뒤집으며 나타난다. 다시 열어 보는 카드는 처음부터 앞면이다. */
  flip?: boolean;
  /** 저장하지 못했다는 안내처럼 카드 바로 가까이에 둘 것 */
  notice?: ReactNode;
}

/** 뽑은 카드와 풀이. 오늘의 카드 한 장과 3카드에 함께 쓴다. 뽑기와 저장은 부르는 화면이 맡는다. */
export function ReadingView({
  reading,
  provider,
  onReload,
  flip = false,
  notice,
}: ReadingViewProps) {
  const { state, retry } = useInterpretation(reading, provider);
  const [topic, setTopic] = useState<Topic>('love');
  const interpretation = state.status === 'done' ? state.value : null;
  const textOf = ({ position }: DrawnCard) =>
    interpretation?.cards.find((text) => text.position === position);
  const loading = state.status === 'loading' && <Loading className={styles.loading} />;
  let problem: ReactNode;
  if (state.status === 'unknown-provider') {
    problem = (
      <Notice>
        <p>이 기록의 풀이를 불러올 수 없어요. 지금 버전의 앱에는 없는 방식으로 만든 풀이예요.</p>
      </Notice>
    );
  } else if (state.status === 'failed') {
    problem = (
      <LoadFailure
        needsReload={state.error instanceof ReloadRequiredError}
        onRetry={retry}
        onReload={onReload}
      />
    );
  }
  const isDaily = reading.kind === 'daily';
  const cardClass = flip ? `${styles.card} ${styles.flipping}` : styles.card;

  return (
    <div className={isDaily ? styles.view : `${styles.view} wide`}>
      {reading.question !== null && (
        <p className={styles.question}>
          <span className={styles.questionLabel}>질문</span>
          {reading.question}
        </p>
      )}
      {interpretation?.summary && (
        <section className={`paper ${styles.narrow}`}>
          <SectionTitle of={TITLES.summary} />
          <p>{interpretation.summary}</p>
        </section>
      )}
      {!isDaily && notice}
      {!isDaily && problem}
      {isDaily ? (
        reading.cards.map((card) => {
          const text = textOf(card);
          return (
            <article key={card.cardId} className={cardClass}>
              <Picture card={card} flip={flip} />
              {notice}
              {loading}
              {problem}
              {text && (
                <div className={`paper ${styles.texts}`}>
                  <Passage level="h2" title={TITLES.general}>
                    {text.general}
                  </Passage>
                  {TOPICS.map((each) => (
                    <Passage key={each} level="h2" title={TITLES[each]}>
                      {text.topics[each]}
                    </Passage>
                  ))}
                </div>
              )}
            </article>
          );
        })
      ) : (
        <div className={styles.three}>
          {loading}
          {interpretation && (
            <RadioBar
              label="주제"
              options={TOPICS.map((each) => [each, TITLES[each]])}
              value={topic}
              onChange={setTopic}
              className={styles.topics}
            />
          )}
          {reading.cards
            .toSorted((a, b) => POSITIONS.indexOf(a.position!) - POSITIONS.indexOf(b.position!))
            .map((card) => {
              const text = textOf(card);
              return (
                <article key={card.cardId} className={cardClass}>
                  <SectionTitle of={TITLES[card.position!]} />
                  <Picture card={card} flip={flip} />
                  {text && (
                    <>
                      <div className={`paper ${styles.texts}`}>
                        <Passage level="h3" title={TITLES.place}>
                          {text.positionText}
                        </Passage>
                        <Passage level="h3" title={TITLES.general}>
                          {text.general}
                        </Passage>
                      </div>
                      <div className={`paper ${styles.topic}`}>
                        <Passage level="h3" title={TITLES[topic]}>
                          {text.topics[topic]}
                        </Passage>
                      </div>
                    </>
                  )}
                </article>
              );
            })}
        </div>
      )}
    </div>
  );
}

function Picture({ card: { cardId, reversed }, flip }: { card: DrawnCard; flip: boolean }) {
  // 저장소와 뽑기는 78장의 id만 내놓는다.
  const card = getCard(cardId)!;
  const front = <Card card={card} reversed={reversed} />;
  return (
    <div className={styles.picture}>
      {flip ? (
        <div className={styles.turning}>
          {front}
          <CardBack />
        </div>
      ) : (
        front
      )}
      <NamePlate of={card} reversed={reversed} />
    </div>
  );
}
