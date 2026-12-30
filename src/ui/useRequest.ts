import { useEffect, useState } from 'react';

export type RequestState<T> =
  | { status: 'loading' }
  | { status: 'done'; value: T }
  | { status: 'failed'; error: unknown };

/**
 * input으로 요청을 보내고 그 상태를 돌려준다. 화면을 떠나거나 input이 바뀌면 진행 중인 요청을 취소한다.
 * send는 그릴 때마다 새로 만들지 않은 함수여야 한다. undefined면 보내지 않는다.
 */
export function useRequest<T>(
  send: ((input: string, signal: AbortSignal) => Promise<T>) | undefined,
  input: string,
): { state: RequestState<T>; retry: () => void } {
  const [attempt, setAttempt] = useState(0);
  const [settled, setSettled] = useState<{
    send: typeof send;
    input: string;
    attempt: number;
    state: RequestState<T>;
  }>();

  useEffect(() => {
    if (!send) return;
    const controller = new AbortController();
    const settle = (state: RequestState<T>) => {
      if (!controller.signal.aborted) setSettled({ send, input, attempt, state });
    };
    send(input, controller.signal).then(
      (value) => settle({ status: 'done', value }),
      (error: unknown) => settle({ status: 'failed', error }),
    );
    return () => controller.abort();
  }, [send, input, attempt]);

  const isCurrent =
    settled?.send === send && settled?.input === input && settled.attempt === attempt;
  return {
    state: isCurrent ? settled.state : { status: 'loading' },
    retry: () => setAttempt((count) => count + 1),
  };
}
