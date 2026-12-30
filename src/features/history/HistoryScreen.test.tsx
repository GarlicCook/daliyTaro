import { act, cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { Router } from 'wouter';
import { useHashLocation } from 'wouter/use-hash-location';
import type { Reading } from '../../domain/reading.ts';
import {
  blockedArea,
  fakeArea,
  threeCardReading,
  threeCardReadings,
} from '../../storage/fixtures.ts';
import { BACKUP_PREFIX, STORE_KEY, type StorageArea } from '../../storage/schema.ts';
import { createStore } from '../../storage/store.ts';
import { HistoryScreen } from './HistoryScreen.tsx';

// 초점, 스크롤, 물음에 답하는 흐름은 브라우저가 있는 e2e/history.spec.ts가 본다.
beforeEach(() => {
  history.replaceState(null, '');
  Element.prototype.scrollIntoView = () => {};
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
});
afterEach(cleanup);

const areaWith = (readings: object[]) =>
  fakeArea({ [STORE_KEY]: JSON.stringify({ schemaVersion: 1, dailyDraws: [], readings }) });

function open(area: () => StorageArea) {
  const store = createStore({ area });
  render(
    <Router hook={useHashLocation}>
      <HistoryScreen store={store} />
    </Router>,
  );
  return store;
}

const press = (name: string | RegExp) => userEvent.click(screen.getByRole('button', { name }));
const links = () => within(screen.getByRole('list')).getAllByRole('link');
const daily: Reading = {
  ...threeCardReading('daily'),
  kind: 'daily',
  question: null,
  cards: [{ cardId: 'major-00', reversed: false, position: null }],
};

test('카드는 저장된 순서와 상관없이 과거, 현재, 미래 순으로 적는다', () => {
  const reading = threeCardReading('three');
  reading.cards.reverse();
  const area = areaWith([reading]);
  open(() => area);
  expect(links()[0]!.textContent).toMatch(/과거 펜타클 기사 .*현재 펜타클 여왕 .*미래 펜타클 왕/);
});

test('같은 날 같은 질문으로 만든 기록도 지우기 버튼의 이름이 서로 다르다', () => {
  const other = threeCardReading('other');
  other.cards[2] = { cardId: 'cups-07', reversed: false, position: 'future' };
  const area = areaWith([daily, threeCardReading('three'), other]);
  open(() => area);
  for (const name of [
    '2026년 12월 25일 바보 기록 지우기',
    '2026년 12월 25일 펜타클 기사, 펜타클 여왕, 펜타클 왕 기록 지우기',
    '2026년 12월 25일 펜타클 기사, 펜타클 여왕, 컵 7 기록 지우기',
  ]) {
    expect(screen.getByRole('button', { name })).toBeTruthy();
  }
});

test('남은 자리는 1,900건부터 알린다', () => {
  const area = areaWith(threeCardReadings(1899));
  const store = open(() => area);
  expect(screen.queryByText(/남은 자리/)).toBeNull();
  act(() => void store.addReading(threeCardReading('new')));
  expect(screen.getByText(/남은 자리는 100개예요/)).toBeTruthy();
  expect(screen.queryByText(/지워야 해요/)).toBeNull();
});

test('떠나 있는 동안 새 기록이 위에 쌓여도, 돌아오면 열었던 기록이 목록에 있다', () => {
  const readings = threeCardReadings(60);
  const opened = readings[49]!.id;
  history.replaceState({ leftBy: `#/reading/${opened}` }, '');
  const area = areaWith([threeCardReading('new-1'), threeCardReading('new-2'), ...readings]);
  open(() => area);
  expect(links().at(-1)!.getAttribute('href')).toBe(`#/reading/${opened}`);
  expect(links()).toHaveLength(52);
});

test('더 보기로 늘린 개수는 화면을 새로 그려도 남는다', async () => {
  const area = areaWith(threeCardReadings(170));
  open(() => area);
  await press('더 보기');
  await press('더 보기');
  cleanup();
  open(() => area);
  expect(links()).toHaveLength(150);
  expect(screen.getByText('170개 가운데 150개를 보고 있어요.')).toBeTruthy();
});

test('저장되지 않은 기록만 있으면 모두 사라진다고 한 번만 알린다', () => {
  const store = open(blockedArea);
  act(() => {
    store.addReading(threeCardReading('first'));
    store.addReading(threeCardReading('second'));
  });
  expect(links()).toHaveLength(2);
  expect(screen.getByText(/저장되지 않아요/).textContent).toBe(
    '이 기록은 저장되지 않아요. 새로고침하거나 창을 닫으면 사라져요.',
  );
});

test('가득 차서 저장하지 않은 기록도 맨 위에 있고, 지워도 저장된 기록은 그대로다', async () => {
  const area = areaWith(threeCardReadings(2000));
  const before = area.getItem(STORE_KEY);
  const store = open(() => area);
  act(() => {
    store.addReading(daily);
    store.declineSaving(daily.id);
  });
  expect(links()[0]!.getAttribute('href')).toBe('#/reading/daily');
  expect(screen.getByText(/맨 위의 기록 1개는 저장되지 않아요/)).toBeTruthy();
  expect(screen.getByText(/남은 자리는 0개예요/)).toBeTruthy();

  await press('2026년 12월 25일 바보 기록 지우기');
  expect(screen.getByRole('dialog').textContent).toMatch(/되살릴 수 없어요/);
  await press('지우기');
  expect(links()[0]!.getAttribute('href')).toBe('#/reading/reading-1999');
  expect(screen.queryByText(/저장되지 않아요/)).toBeNull();
  expect(area.getItem(STORE_KEY)).toBe(before);
});

test('저장하지 못한 기록을 이제 저장할 수 있으면 방법을 알리고, 저장하지 않기로 했으면 알리지 않는다', () => {
  const area = areaWith(threeCardReadings(2000));
  const store = open(() => area);
  const howToSave = () => screen.queryByText(/기록을 열면 저장 버튼이 있어요/);
  act(() => void store.addReading(daily));
  expect(howToSave()).toBeNull();
  act(() => void store.deleteReading('reading-1000'));
  expect(howToSave()).toBeTruthy();
  act(() => store.declineSaving(daily.id));
  expect(howToSave()).toBeNull();
});

test('기기에 저장된 원본을 바꿀 수 없을 때는 어느 기록이 사라지고 어느 것이 남는지 알린다', async () => {
  // 잘못된 기록이 섞였는데 백업 자리가 없어 원본을 그대로 두고 메모리에서 이어 가는 상태
  const area = areaWith([{ ...daily, cards: [] }, threeCardReading('on-device')]);
  for (const day of [20, 21, 22]) {
    area.setItem(`${BACKUP_PREFIX}2026-12-${day}T03:00:00.000Z`, `원본 ${day}`);
  }
  const store = open(() => area);
  act(() => void store.addReading(daily));
  expect(screen.getByText(/맨 위의 기록 1개는 저장되지 않아요/)).toBeTruthy();

  const gone = /되살릴 수 없어요/;
  const stays = /다시 열면 또 보일 수 있어요/;
  const cannotRedraw = /같은 날 다시 뽑을 수 없어요/;
  const [newest, onDevice] = screen.getAllByRole('button', { name: /기록 지우기$/ });
  const askedText = () => screen.getByRole('dialog').textContent;
  await userEvent.click(newest!);
  expect(askedText()).toMatch(gone);
  expect(askedText()).toMatch(cannotRedraw);
  expect(askedText()).not.toMatch(stays);
  await press('취소');
  await userEvent.click(onDevice!);
  expect(askedText()).toMatch(stays);
  expect(askedText()).not.toMatch(gone);
  expect(askedText()).not.toMatch(cannotRedraw);
  await press('취소');
  await press('모두 지우기');
  for (const text of [gone, stays, cannotRedraw]) expect(askedText()).toMatch(text);
});
