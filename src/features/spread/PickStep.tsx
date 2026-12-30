import { type KeyboardEvent, type Ref, useId, useRef, useState } from 'react';
import { POSITIONS } from '../../domain/reading.ts';
import type { SpreadDraft } from '../../storage/draft.ts';
import { CardBack } from '../../ui/components/CardBack.tsx';
import { TITLES } from '../../ui/titles.ts';
import styles from './PickStep.module.css';
import { pickedCards, positionOf } from './pick.ts';

/** 덱 한 줄의 카드 수. PickStep.module.css의 열 수와 같아야 한다. */
const ROW = 26;

/** 결과를 볼 수 있기까지 남은 카드 수로 찾는다. */
const PROGRESS = [
  '세 장을 다 골랐어요.',
  '한 장 더 고르면 볼 수 있어요.',
  '두 장 더 고르면 볼 수 있어요.',
  '세 장을 고르면 볼 수 있어요.',
];

interface PickStepProps {
  draft: SpreadDraft;
  /** 덱의 place번째 카드를 눌렀을 때 */
  onToggle: (place: number) => void;
  onRestart: () => void;
  onReveal: () => void;
}

/** 둘째 단계. 뒤집힌 78장에서 세 장을 고른다. */
export function PickStep({ draft, onToggle, onRestart, onReveal }: PickStepProps) {
  const deck = useRef<HTMLDivElement>(null);
  const progressId = useId();
  const left = POSITIONS.length - pickedCards(draft).length;

  function takeBack(place: number) {
    onToggle(place);
    // 누른 버튼이 사라지므로, 덱으로 돌아간 카드로 초점을 옮긴다.
    (deck.current!.children[place] as HTMLElement).focus();
  }

  return (
    <div className={`${styles.step} wide`}>
      <div className={styles.asked}>
        <p className={styles.question}>
          <span className="visually-hidden">질문: </span>
          {draft.question}
        </p>
        <button type="button" onClick={onRestart}>
          처음부터
        </button>
      </div>
      <p>끌리는 카드 세 장을 고르세요.</p>
      <ul className={styles.seats} aria-label="카드를 놓을 자리">
        {POSITIONS.map((position) => {
          const place = draft.picks[position];
          return (
            <li key={position}>
              {place === null ? (
                <p className={styles.seat}>
                  <span className={styles.empty} />
                  <span>
                    {TITLES[position]} <small>빈자리</small>
                  </span>
                </p>
              ) : (
                <button
                  type="button"
                  className={styles.seat}
                  onClick={() => takeBack(place)}
                >
                  <CardBack />
                  <span>
                    {TITLES[position]} <small>빼기</small>
                  </span>
                </button>
              )}
            </li>
          );
        })}
      </ul>
      <Deck ref={deck} draft={draft} onToggle={onToggle} />
      <div className={styles.finish}>
        <p id={progressId} role="status">
          {PROGRESS[left]}
        </p>
        <button
          type="button"
          className="primary"
          disabled={left > 0}
          aria-describedby={progressId}
          onClick={onReveal}
        >
          이 세 장으로 보기
        </button>
      </div>
    </div>
  );
}

interface DeckProps extends Pick<PickStepProps, 'draft' | 'onToggle'> {
  ref: Ref<HTMLDivElement>;
}

/** 뒤집힌 78장. Tab은 한 장에만 멈추고, 그 안에서는 화살표, Home, End로 옮긴다. */
function Deck({ ref, draft: { deck, picks }, onToggle }: DeckProps) {
  const [current, setCurrent] = useState(0);
  const hintId = useId();
  const isFull = positionOf(picks, null) === undefined;

  function move(event: KeyboardEvent<HTMLElement>) {
    // Alt+왼쪽 화살표 같은 브라우저 단축키는 그대로 둔다.
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const target = {
      ArrowLeft: current - 1,
      ArrowRight: current + 1,
      ArrowUp: current - ROW,
      ArrowDown: current + ROW,
      Home: 0,
      End: deck.length - 1,
    }[event.key];
    if (target === undefined) return;
    event.preventDefault();
    if (deck[target]) (event.currentTarget.children[target] as HTMLElement).focus();
  }

  return (
    <>
      <p id={hintId} className={styles.hint}>
        화살표, Home, End로 옮기고 Enter로 골라요.
      </p>
      <div
        ref={ref}
        className={styles.deck}
        role="group"
        aria-label={`뒤집힌 카드 ${deck.length}장`}
        aria-describedby={hintId}
        onKeyDown={move}
      >
        {deck.map((_, place) => {
          const position = positionOf(picks, place);
          const name = `뒤집힌 카드 ${place + 1} / ${deck.length}`;
          return (
            <button
              key={place}
              type="button"
              className={styles.card}
              tabIndex={place === current ? 0 : -1}
              aria-label={position ? `${name}, ${TITLES[position]} 자리에 놓음` : name}
              aria-pressed={position !== undefined}
              aria-disabled={isFull && !position}
              onFocus={() => setCurrent(place)}
              onClick={() => onToggle(place)}
            >
              <CardBack />
              {position && <span className={styles.mark}>{TITLES[position]}</span>}
            </button>
          );
        })}
      </div>
    </>
  );
}
