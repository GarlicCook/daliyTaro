import type { CardId } from '../domain/cards.ts';
import type { DrawnCard, Position, Reading, Topic } from '../domain/reading.ts';

export interface InterpretationRequest {
  kind: Reading['kind'];
  question: string | null;
  cards: DrawnCard[];
}

export interface CardInterpretation {
  cardId: CardId;
  reversed: boolean;
  position: Position | null;
  /** 오늘의 카드는 null */
  positionText: string | null;
  general: string;
  topics: Record<Topic, string>;
}

export interface Interpretation {
  providerId: string;
  cards: CardInterpretation[];
  /** 카드를 함께 읽은 글. 없으면 null */
  summary: string | null;
}

export interface InterpretationProvider {
  /** 기록에 저장되므로 한번 정하면 바꾸지 않는다. */
  readonly id: string;
  /** 새로고침해야 풀리는 실패만 ReloadRequiredError로 알린다. 다른 예외에는 화면이 다시 시도를 권한다. */
  interpret(request: InterpretationRequest, signal?: AbortSignal): Promise<Interpretation>;
}

/** 새 버전이 올라와 이 화면이 아는 파일이 사라졌을 때처럼, 다시 시도해도 풀리지 않는 실패 */
export class ReloadRequiredError extends Error {
  override name = 'ReloadRequiredError';
}
