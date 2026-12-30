import { CARDS } from '../domain/cards.ts';
import type { DeckCard } from '../domain/deck.ts';
import { normalizeQuestion, type Position, POSITIONS } from '../domain/reading.ts';
import { parseJson } from '../parseJson.ts';
import { isDeckCard, isObject, type StorageArea } from './schema.ts';

export const DRAFT_KEY = 'daliytaro:draft';

/** 3카드 스프레드에서 카드를 고르는 중의 상태 */
export interface SpreadDraft {
  question: string;
  /** 78자리에 놓인 카드 */
  deck: readonly DeckCard[];
  /** 자리마다 고른 카드가 deck의 몇 번째인지. 비었으면 null */
  picks: Readonly<Record<Position, number | null>>;
}

export interface DraftStore {
  /** 카드를 고르기 전에 적던 질문. 다른 화면에 다녀와도 남고, 새로고침하면 사라진다. */
  loadQuestion(): string;
  saveQuestion(question: string): void;
  /** 초안이 없거나 형식이 틀리면 null */
  load(): SpreadDraft | null;
  save(draft: SpreadDraft): void;
  /** 적던 질문과 초안을 모두 지운다. */
  clear(): void;
}

function isDraft(value: unknown): value is SpreadDraft {
  if (!isObject(value)) return false;
  const { question, deck, picks } = value;
  if (typeof question !== 'string' || normalizeQuestion(question) === null) return false;
  if (!Array.isArray(deck) || deck.length !== CARDS.length || !deck.every(isDeckCard)) return false;
  if (new Set(deck.map((card) => card.cardId)).size !== CARDS.length) return false;
  if (!isObject(picks)) return false;
  const picked = POSITIONS.map((position) => picks[position]).filter((place) => place !== null);
  return (
    new Set(picked).size === picked.length &&
    picked.every((place) => typeof place === 'number' && deck[place] !== undefined)
  );
}

/** 접근만 해도 예외가 날 수 있어 저장 공간은 함수로 받는다. */
export function createDraftStore(area: () => StorageArea = () => sessionStorage): DraftStore {
  // sessionStorage에 쓰지 못해도 이 탭에서는 이어서 고를 수 있게 마지막 초안을 들고 있는다.
  let latest: SpreadDraft | null = null;
  let typed = '';

  return {
    loadQuestion: () => typed,
    saveQuestion(question) {
      typed = question;
    },
    load() {
      if (latest) return latest;
      try {
        const saved = parseJson(area().getItem(DRAFT_KEY) ?? '');
        return isDraft(saved) ? saved : null;
      } catch {
        return null;
      }
    },
    save(draft) {
      latest = draft;
      try {
        area().setItem(DRAFT_KEY, JSON.stringify(draft));
      } catch {
        // 메모리에만 남는다. 새로고침하면 사라진다.
      }
    },
    clear() {
      typed = '';
      latest = null;
      try {
        area().removeItem(DRAFT_KEY);
      } catch {
        // 접근할 수 없으면 저장된 초안도 없다.
      }
    },
  };
}
