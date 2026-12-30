import { useMemo } from 'react';
import type {
  Interpretation,
  InterpretationProvider,
  InterpretationRequest,
} from '../../interpretation/types.ts';
import { type RequestState, useRequest } from '../../ui/useRequest.ts';

export type InterpretationState = RequestState<Interpretation> | { status: 'unknown-provider' };

/** 풀이를 요청한다. 화면을 떠나거나 다른 리딩으로 바뀌면 진행 중인 요청을 취소한다. */
export function useInterpretation(
  { kind, question, cards }: InterpretationRequest,
  provider: InterpretationProvider | undefined,
): { state: InterpretationState; retry: () => void } {
  const send = useMemo(
    () =>
      provider &&
      ((request: string, signal: AbortSignal) =>
        provider.interpret(JSON.parse(request) as InterpretationRequest, signal)),
    [provider],
  );
  // 저장소를 다시 읽으면 내용이 같은 기록도 새 객체가 된다. 그때마다 다시 요청하지 않도록 내용으로 비교한다.
  const { state, retry } = useRequest(
    send,
    JSON.stringify({ kind, question, cards } satisfies InterpretationRequest),
  );
  return { state: provider ? state : { status: 'unknown-provider' }, retry };
}
