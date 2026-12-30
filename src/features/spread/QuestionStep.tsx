import { type FormEvent, useId, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { normalizeQuestion, QUESTION_MAX_LENGTH } from '../../domain/reading.ts';
import styles from './QuestionStep.module.css';

interface QuestionStepProps {
  /** 전에 적던 질문 */
  initial: string;
  onType: (text: string) => void;
  onSubmit: (question: string) => void;
}

/** 첫 단계. 앞뒤 공백을 뺀 질문을 넘긴다. */
export function QuestionStep({ initial, onType, onSubmit }: QuestionStepProps) {
  const [isRejected, setIsRejected] = useState(false);
  const input = useRef<HTMLTextAreaElement>(null);
  const id = useId();

  function submit(event: FormEvent) {
    event.preventDefault();
    const question = normalizeQuestion(input.current!.value);
    if (question !== null) {
      onSubmit(question);
      return;
    }
    // 까닭이 입력칸에 연결된 뒤에 초점을 옮겨야 화면 낭독기가 함께 읽는다.
    flushSync(() => setIsRejected(true));
    input.current!.focus();
  }

  return (
    <form className={`paper ${styles.form}`} noValidate onSubmit={submit}>
      <p>마음에 걸리는 일을 질문 하나로 적어 주세요. 카드 세 장으로 과거, 현재, 미래를 풀어 드려요.</p>
      <div className={styles.field}>
        <label htmlFor={`${id}-input`}>질문</label>
        <textarea
          id={`${id}-input`}
          ref={input}
          rows={3}
          maxLength={QUESTION_MAX_LENGTH}
          defaultValue={initial}
          required
          aria-invalid={isRejected}
          aria-describedby={isRejected ? `${id}-reason ${id}-hint` : `${id}-hint`}
          onChange={(event) => {
            onType(event.target.value);
            setIsRejected(false);
          }}
        />
        {isRejected && (
          <p id={`${id}-reason`} className={styles.reason}>
            질문을 적어야 카드를 고를 수 있어요.
          </p>
        )}
        <p id={`${id}-hint`} className={styles.hint}>
          {QUESTION_MAX_LENGTH}자까지 적을 수 있어요. 질문은 이 기기 밖으로 보내지 않아요.
        </p>
      </div>
      <button type="submit" className="primary">
        카드 고르기
      </button>
    </form>
  );
}
