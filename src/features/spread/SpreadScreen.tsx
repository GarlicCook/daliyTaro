import { useState } from 'react';
import { useLocation } from 'wouter';
import { systemClock } from '../../domain/clock.ts';
import { cryptoRandom } from '../../domain/random.ts';
import { createReading } from '../../domain/reading.ts';
import { DEFAULT_PROVIDER_ID } from '../../interpretation/registry.ts';
import type { DraftStore, SpreadDraft } from '../../storage/draft.ts';
import type { Store } from '../../storage/store.ts';
import { Title } from '../../ui/components/Title.tsx';
import { focusTitle } from '../../ui/focusTitle.ts';
import { TITLES } from '../../ui/titles.ts';
import { JUST_MADE } from '../reading/ReadingScreen.tsx';
import { PickStep } from './PickStep.tsx';
import { pickedCards, startDraft, togglePick } from './pick.ts';
import { QuestionStep } from './QuestionStep.tsx';

/** 질문을 적고 카드 세 장을 고르는 화면. 고르던 초안이 있으면 이어서 고른다. */
export function SpreadScreen({ store, drafts }: { store: Store; drafts: DraftStore }) {
  const [draft, setDraft] = useState(() => drafts.load());
  const [, navigate] = useLocation();

  function change(next: SpreadDraft) {
    drafts.save(next);
    setDraft(next);
  }

  function start(question: string) {
    change(startDraft(question, cryptoRandom));
    focusTitle();
  }

  function restart() {
    drafts.clear();
    setDraft(null);
    focusTitle();
  }

  function reveal(finished: SpreadDraft) {
    const reading = createReading(
      {
        kind: 'three-card',
        question: finished.question,
        cards: pickedCards(finished),
        providerId: DEFAULT_PROVIDER_ID,
      },
      systemClock.now(),
      cryptoRandom,
    );
    // 저장에 실패해도 지운다. 초안이 남으면 돌아와서 같은 리딩을 또 만들 수 있다.
    drafts.clear();
    store.addReading(reading);
    navigate(`/reading/${reading.id}`, { state: JUST_MADE });
  }

  return (
    <>
      <Title of={TITLES.spread} />
      {draft ? (
        <PickStep
          draft={draft}
          onToggle={(place) => change(togglePick(draft, place))}
          onRestart={restart}
          onReveal={() => reveal(draft)}
        />
      ) : (
        <QuestionStep
          initial={drafts.loadQuestion()}
          onType={drafts.saveQuestion}
          onSubmit={start}
        />
      )}
    </>
  );
}
