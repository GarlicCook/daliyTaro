import { describe, expect, test } from 'vitest';
import { shuffleDeck } from '../domain/deck.ts';
import { seededRandom } from '../domain/fixtures.ts';
import { createDraftStore, DRAFT_KEY, type SpreadDraft } from './draft.ts';
import { blockedArea, fakeArea } from './fixtures.ts';

const draft: SpreadDraft = {
  question: '이직해도 될까요?',
  deck: shuffleDeck(seededRandom(1)),
  picks: { past: 77, present: 0, future: null },
};

test('저장한 초안은 새로고침한 뒤에도 그대로 나오고, 지우면 나오지 않는다', () => {
  const area = fakeArea();
  expect(createDraftStore(() => area).load()).toBeNull();

  createDraftStore(() => area).save(draft);
  expect([...area.items.keys()]).toEqual(['daliytaro:draft']);
  const reloaded = createDraftStore(() => area);
  expect(reloaded.load()).toEqual(draft);

  reloaded.clear();
  expect(reloaded.load()).toBeNull();
  expect(area.items.size).toBe(0);
  expect(createDraftStore(() => area).load()).toBeNull();
});

test('다시 저장하면 마지막 초안이 나온다', () => {
  const area = fakeArea();
  const drafts = createDraftStore(() => area);
  drafts.save(draft);
  const next = { ...draft, picks: { ...draft.picks, future: 12 } };
  drafts.save(next);
  expect(drafts.load()).toEqual(next);
  expect(createDraftStore(() => area).load()).toEqual(next);
});

test('적던 질문은 이 탭의 메모리에만 있고, 초안을 지우면 함께 지워진다', () => {
  const area = fakeArea();
  const drafts = createDraftStore(() => area);
  expect(drafts.loadQuestion()).toBe('');
  drafts.saveQuestion('이직해도 ');
  expect(drafts.loadQuestion()).toBe('이직해도 ');
  expect(area.items.size).toBe(0);
  drafts.clear();
  expect(drafts.loadQuestion()).toBe('');
});

describe('형식이 틀린 초안은 null', () => {
  const { deck, picks } = draft;
  test.each<[string, unknown]>([
    ['객체가 아님', [draft]],
    ['질문이 없음', { deck, picks }],
    ['공백뿐인 질문', { ...draft, question: '  ' }],
    ['201자 질문', { ...draft, question: '가'.repeat(201) }],
    ['77장', { ...draft, deck: deck.slice(1) }],
    ['같은 카드가 두 장', { ...draft, deck: [...deck.slice(1), deck[1]] }],
    ['없는 카드', { ...draft, deck: [...deck.slice(1), { cardId: 'major-22', reversed: false }] }],
    ['방향이 없음', { ...draft, deck: [...deck.slice(1), { cardId: deck[0]!.cardId }] }],
    ['고른 자리가 없음', { ...draft, picks: undefined }],
    ['자리 하나가 빠짐', { ...draft, picks: { past: 1, present: 2 } }],
    ['범위를 벗어난 자리', { ...draft, picks: { ...picks, future: 78 } }],
    ['정수가 아닌 자리', { ...draft, picks: { ...picks, future: 1.5 } }],
    ['같은 카드를 두 자리에 놓음', { ...draft, picks: { ...picks, future: 0 } }],
  ])('%s', (_, saved) => {
    const area = fakeArea({ [DRAFT_KEY]: JSON.stringify(saved) });
    expect(createDraftStore(() => area).load()).toBeNull();
  });

  test('파손된 JSON', () => {
    const area = fakeArea({ [DRAFT_KEY]: JSON.stringify(draft).slice(0, -1) });
    expect(createDraftStore(() => area).load()).toBeNull();
  });
});

describe('sessionStorage가 예외를 던져도 같은 탭에서는 이어서 고를 수 있다', () => {
  test('접근할 수 없을 때', () => {
    const drafts = createDraftStore(blockedArea);
    expect(drafts.load()).toBeNull();
    drafts.save(draft);
    expect(drafts.load()).toEqual(draft);
    drafts.clear();
    expect(drafts.load()).toBeNull();
    // 새로고침하면 사라진다.
    drafts.save(draft);
    expect(createDraftStore(blockedArea).load()).toBeNull();
  });

  test('쓰기만 실패할 때는 저장된 옛 초안이 아니라 마지막 초안이 나온다', () => {
    const area = fakeArea();
    const drafts = createDraftStore(() => area);
    drafts.save(draft);
    area.quota = 0;
    const next = { ...draft, picks: { ...draft.picks, future: 12 } };
    drafts.save(next);
    expect(drafts.load()).toEqual(next);
    drafts.clear();
    expect(drafts.load()).toBeNull();
  });
});

test('따로 넘기지 않으면 브라우저의 sessionStorage를 쓴다', () => {
  createDraftStore().save(draft);
  expect(JSON.parse(sessionStorage.getItem(DRAFT_KEY)!)).toEqual(draft);
  createDraftStore().clear();
  expect(sessionStorage.getItem(DRAFT_KEY)).toBeNull();
});
