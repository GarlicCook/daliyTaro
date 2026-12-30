import type { Page } from '@playwright/test';
import type { Reading } from '../src/domain/reading.ts';
import { threeCardReading, threeCardReadings } from '../src/storage/fixtures.ts';
import { expect, test } from './fixtures.ts';
import { button, heading } from './locators.ts';
import {
  blockStorage,
  documentWith,
  failSaving,
  openWith,
  readStore,
  STORE_KEY,
} from './storage.ts';

const menu = (page: Page, name: string) =>
  page.getByRole('navigation').getByRole('link', { name, exact: true });
const cards = (page: Page) => page.getByRole('article');
const items = (page: Page) => page.getByRole('main').getByRole('listitem');
const link = (page: Page, index: number) => items(page).nth(index).getByRole('link');
const deleteButton = (page: Page, index: number) => items(page).nth(index).getByRole('button');
const dialog = (page: Page) => page.getByRole('dialog');
const confirmButton = (page: Page, name: string) =>
  dialog(page).getByRole('button', { name, exact: true });

const DAILY: Reading = {
  id: 'daily',
  kind: 'daily',
  createdAt: '2026-12-25T03:00:00.000Z',
  dateKey: '2026-12-25',
  question: null,
  cards: [{ cardId: 'major-12', reversed: true, position: null }],
  providerId: 'builtin',
};

const openHistory = (page: Page, document: string) =>
  openWith(page, { [STORE_KEY]: document }, '#/history');

/** 메뉴에서 시작해 3카드를 끝까지 마친다. */
async function makeSpread(page: Page, question: string) {
  await menu(page, '세 장').click();
  await page.getByRole('textbox', { name: '질문' }).fill(question);
  await button(page, '카드 고르기').click();
  for (const place of [1, 2, 3]) await button(page, `뒤집힌 카드 ${place} / 78`).click();
  await button(page, '이 세 장으로 보기').click();
  await expect(cards(page)).toHaveCount(3);
}

test('기록을 50건씩 보여 주고, 열면 결과가 나오며, 뒤로 가면 열었던 항목으로 돌아온다', async ({
  page,
}) => {
  const markup = '<img src=x onerror=alert(1)>';
  const three = { ...threeCardReading('three', markup), dateKey: '2026-12-24' };
  three.cards[1]!.reversed = true;
  await openHistory(page, documentWith({ readings: [DAILY, three, ...threeCardReadings(118)] }));
  await expect(items(page)).toHaveCount(50);
  await expect(link(page, 0)).toHaveAccessibleName(
    '2026년 12월 25일 오늘의 카드 매달린 사람, 역방향',
  );
  await expect(link(page, 1)).toHaveAccessibleName(
    `2026년 12월 24일 세 장 뽑기 ${markup} 과거 펜타클 기사 현재 펜타클 여왕, 역방향 미래 펜타클 왕`,
  );

  await link(page, 0).click();
  await expect(cards(page)).toContainText('매달린 사람');
  await expect(page.getByRole('heading', { name: '금전' })).toBeVisible();
  await page.goBack();
  await expect(link(page, 0)).toBeFocused();

  await button(page, '더 보기').click();
  await expect(items(page)).toHaveCount(100);
  await expect(link(page, 50)).toBeFocused();
  await expect(link(page, 50)).toBeInViewport({ ratio: 1 });

  await link(page, 72).scrollIntoViewIfNeeded();
  const before = (await link(page, 72).boundingBox())!;
  await link(page, 72).click();
  await expect(cards(page)).toHaveCount(3);
  await expect(heading(page)).toBeFocused();
  await page.goBack();
  await expect(items(page)).toHaveCount(100);
  await expect(link(page, 72)).toBeFocused();
  expect(Math.abs((await link(page, 72).boundingBox())!.y - before.y)).toBeLessThanOrEqual(50);

  await button(page, '더 보기').click();
  await expect(items(page)).toHaveCount(120);
  await expect(link(page, 100)).toBeFocused();
  await expect(button(page, '더 보기')).toHaveCount(0);
});

test('2,000건이어도 첫 50건이 1초 안에 보이고, 긴 질문이 옆으로 넘치지 않는다', async ({ page }) => {
  await page.addInitScript(() => {
    const observer = new MutationObserver(() => {
      if (document.querySelectorAll('main li').length < 50) return;
      observer.disconnect();
      // 다음 프레임을 그린 뒤
      requestAnimationFrame(() => setTimeout(() => performance.mark('list-shown')));
    });
    observer.observe(document, { childList: true, subtree: true });
  });
  /** 앱을 여는 순간부터 50번째 항목이 그려질 때까지의 ms */
  const timeToShow = async () => {
    await expect(items(page)).toHaveCount(50);
    const shown = await page.waitForFunction(
      () => performance.getEntriesByName('list-shown')[0]?.startTime,
    );
    return (await shown.jsonValue())!;
  };

  await openHistory(page, documentWith({ readings: threeCardReadings(2000, '가'.repeat(200)) }));
  // PC가 바쁘면 한 번 잰 시간은 크게 흔들린다. 가장 빠른 것으로 보면, 앱이 느려졌을 때만 끝까지 1초를 넘는다.
  let fastest = await timeToShow();
  for (let retry = 0; retry < 9 && fastest >= 1000; retry++) {
    await page.reload();
    fastest = Math.min(fastest, await timeToShow());
  }
  expect(fastest).toBeLessThan(1000);

  for (const width of [320, 1280]) {
    await page.setViewportSize({ width, height: 740 });
    const { scrollWidth, clientWidth } = await page
      .locator('html')
      .evaluate(({ scrollWidth, clientWidth }) => ({ scrollWidth, clientWidth }));
    expect(scrollWidth).toBe(clientWidth);
  }
});

test('확인을 받은 뒤에만 지우고, 다음 항목이나 제목이 초점을 받으며, 오늘의 카드는 다시 뽑을 수 없다', async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date('2026-12-25T10:00:00+09:00'));
  const { cardId, reversed } = DAILY.cards[0]!;
  const draw = {
    dateKey: DAILY.dateKey,
    card: { cardId, reversed },
    drawnAt: DAILY.createdAt,
    readingId: DAILY.id,
  };
  const others = ['첫째', '둘째', '셋째', '넷째'].map((name) => threeCardReading(name, name));
  const [first, ...rest] = others;
  await openHistory(
    page,
    documentWith({ dailyDraws: [draw], readings: [first!, DAILY, ...rest] }),
  );
  const savedIds = async () => (await readStore(page)).readings.map(({ id }) => id);

  await deleteButton(page, 0).click();
  await expect(dialog(page)).toHaveAccessibleName('이 기록을 지울까요?');
  await expect(dialog(page)).toContainText('첫째');
  await expect(dialog(page)).toContainText('되살릴 수 없어요');
  await expect(confirmButton(page, '취소')).toBeFocused();
  await confirmButton(page, '취소').click();
  await expect(dialog(page)).toHaveCount(0);
  await expect(deleteButton(page, 0)).toBeFocused();
  expect(await savedIds()).toEqual(['첫째', 'daily', '둘째', '셋째', '넷째']);

  // 저장된 내용을 바꾸지 못하면 지운 척하지 않고, 다시 눌러 지울 수 있다.
  await page.evaluate(() => {
    const { setItem } = Storage.prototype;
    Storage.prototype.setItem = () => {
      throw new DOMException('용량 초과', 'QuotaExceededError');
    };
    Object.assign(window, { allowSaving: () => Object.assign(Storage.prototype, { setItem }) });
  });
  await deleteButton(page, 0).click();
  await confirmButton(page, '지우기').click();
  await expect(dialog(page).getByRole('alert')).toContainText('지우지 못했어요');
  expect(await savedIds()).toHaveLength(5);
  await page.evaluate('allowSaving()');
  await confirmButton(page, '지우기').click();
  await expect(items(page)).toHaveCount(4);
  await expect(link(page, 0)).toHaveAccessibleName(/오늘의 카드/);
  await expect(link(page, 0)).toBeFocused();
  expect(await savedIds()).toEqual(['daily', '둘째', '셋째', '넷째']);

  await deleteButton(page, 3).click();
  await confirmButton(page, '지우기').click();
  await expect(items(page)).toHaveCount(3);
  await expect(link(page, 2)).toHaveAccessibleName(/셋째/);
  await expect(link(page, 2)).toBeFocused();

  await deleteButton(page, 0).click();
  await expect(dialog(page)).toContainText('같은 날 다시 뽑을 수 없어요');
  await confirmButton(page, '지우기').click();
  await expect(link(page, 0)).toHaveAccessibleName(/둘째/);
  await expect(link(page, 0)).toBeFocused();
  expect(await savedIds()).toEqual(['둘째', '셋째']);
  await menu(page, '오늘').click();
  await expect(page.getByRole('img', { name: '매달린 사람, 역방향' })).toBeVisible();
  await expect(button(page, '카드 뽑기')).toHaveCount(0);
  await menu(page, '기록').click();

  await button(page, '모두 지우기').click();
  await expect(dialog(page)).toHaveAccessibleName('기록을 모두 지울까요?');
  await expect(dialog(page)).toContainText('기록 2개를 모두 지워요.');
  await confirmButton(page, '취소').click();
  expect(await savedIds()).toHaveLength(2);
  await button(page, '모두 지우기').click();
  await confirmButton(page, '모두 지우기').click();
  await expect(items(page)).toHaveCount(0);
  await expect(heading(page)).toBeFocused();
  await page.reload();
  await expect(page.getByText('보여 줄 기록이 없어요.')).toBeVisible();
  const saved = await readStore(page);
  expect(saved.readings).toEqual([]);
  expect(saved.dailyDraws).toEqual([draw]);
});

test('2,000건에서는 3카드 결과를 저장하지 않거나, 알려 준 기록 하나와 바꿔 저장한다', async ({
  page,
}) => {
  const readings = threeCardReadings(2000);
  readings[1999]!.dateKey = '2024-03-01';
  await openHistory(page, documentWith({ readings }));
  await expect(page.getByText('남은 자리는 0개예요.')).toBeVisible();
  const saved = () => page.evaluate((key) => localStorage.getItem(key), STORE_KEY);
  const before = await saved();
  const question = page.getByText(
    '가장 오래된 기록(2024년 3월 1일, 세 장 뽑기)을 지우고 저장할까요?',
  );

  await makeSpread(page, '저장하지 않을 질문');
  await expect(question).toBeVisible();
  await button(page, '저장하지 않기').click();
  await expect(question).toHaveCount(0);
  await expect(cards(page)).toHaveCount(3);
  expect(await saved()).toBe(before);
  expect(await page.evaluate(() => sessionStorage.getItem('daliytaro:draft'))).toBeNull();
  await page.goBack();
  await expect(page.getByRole('textbox', { name: '질문' })).toHaveValue('');
  await page.reload();
  await expect(page.getByRole('textbox', { name: '질문' })).toHaveValue('');

  await makeSpread(page, '저장할 질문');
  await expect(question).toBeVisible();
  await button(page, '지우고 저장').click();
  await expect(question).toHaveCount(0);
  await expect(cards(page)).toHaveCount(3);
  const [added, ...kept] = (await readStore(page)).readings;
  expect(added).toMatchObject({ kind: 'three-card', question: '저장할 질문' });
  expect(kept).toEqual(readings.slice(0, -1));

  // 스스로 자리를 만들었으면 더는 지우자고 하지 않고 그대로 저장한다.
  await makeSpread(page, '자리를 만들어 남길 질문');
  await expect(button(page, '지우고 저장')).toBeVisible();
  await menu(page, '기록').click();
  await expect(link(page, 0)).toHaveAccessibleName(/자리를 만들어 남길 질문/);
  await expect(link(page, 1)).toHaveAccessibleName(/저장할 질문/);
  await deleteButton(page, 1).click();
  await confirmButton(page, '지우기').click();
  await expect(page.getByText('남은 자리는 1개예요.')).toBeVisible();
  await link(page, 0).click();
  await expect(cards(page)).toHaveCount(3);
  await expect(button(page, '지우고 저장')).toHaveCount(0);
  await button(page, '저장').click();
  await expect(button(page, '저장')).toHaveCount(0);
  const [last, ...rest] = (await readStore(page)).readings;
  expect(last).toMatchObject({ question: '자리를 만들어 남길 질문' });
  expect(rest).toEqual(kept);
});

test('기록이 파손됐으면 원본을 백업 키에 그대로 두고, 앱은 빈 기록으로 뜬다', async ({ page }) => {
  const broken = documentWith({ readings: [threeCardReading('three')] }).slice(0, -20);
  await openHistory(page, broken);
  await expect(page.getByText('저장된 기록을 읽을 수 없어서 새로 시작했어요.')).toBeVisible();
  await expect(heading(page)).toHaveText('리딩 기록');
  await expect(page.getByText('보여 줄 기록이 없어요.')).toBeVisible();
  const backups = await page.evaluate(() =>
    Object.entries({ ...localStorage }).filter(([key]) => key !== 'daliytaro:store'),
  );
  expect(backups).toEqual([
    [expect.stringMatching(/^daliytaro:store:corrupt:\d{4}-\d{2}-\d{2}T[\d:.]+Z$/), broken],
  ]);

  // 새로 시작한 뒤에는 다시 저장된다.
  await page.getByRole('link', { name: '오늘의 카드 뽑기' }).click();
  await button(page, '카드 뽑기').click();
  await expect(cards(page).getByRole('img')).toBeVisible();
  expect((await readStore(page)).readings).toHaveLength(1);
});

const NEWER = JSON.stringify({ schemaVersion: 99, future: true });
for (const { name, prepare, always, onResult } of [
  {
    name: '두 저장소가 모두 막혀 있으면',
    prepare: blockStorage,
    always: '창을 닫으면 기록이 사라져요.',
    onResult: '이 결과는 저장되지 않아요.',
  },
  {
    name: '쓰기만 실패하면',
    prepare: failSaving,
    always: null,
    onResult: '이 기기에 저장하지 못했어요.',
  },
  {
    name: '더 새로운 버전의 기록이 있으면',
    prepare: (page: Page) => openWith(page, { [STORE_KEY]: NEWER }),
    always: '앱을 업데이트해 주세요.',
    onResult: '이 결과는 저장되지 않아요.',
  },
]) {
  test(`${name} 뽑기와 결과는 되고, 저장되지 않는다는 것을 알린다`, async ({ page }) => {
    await prepare(page);
    await page.goto('./');
    const warning = page.getByRole('alert').getByText(always ?? onResult);
    const expectNotices = async () => {
      await expect(page.getByText(onResult)).toBeVisible();
      await expect(warning).toBeVisible();
    };
    await expect(button(page, '카드 뽑기')).toBeVisible();
    await expect(warning).toHaveCount(always ? 1 : 0);
    await button(page, '카드 뽑기').click();
    await expect(cards(page).getByRole('heading', { name: '금전' })).toBeVisible();
    await expect(cards(page).getByRole('img')).toBeVisible();
    await expectNotices();

    if (always) {
      // 이 탭에서는 다른 화면에 다녀와도 뽑은 카드가 남아 있다.
      const name = (await cards(page).getByRole('img').getAttribute('alt'))!;
      await menu(page, '도감').click();
      await expect(warning).toBeVisible();
      await menu(page, '오늘').click();
      await expect(cards(page).getByRole('img')).toHaveAccessibleName(name);
    }
    await makeSpread(page, '저장되지 않는 질문');
    await expect(page.getByRole('radiogroup', { name: '주제' })).toBeVisible();
    await expectNotices();

    // 이 탭에서 만든 기록은 목록에 있고, 저장되지 않는다는 것을 한 번만 알린다.
    await menu(page, '기록').click();
    await expect(warning).toHaveCount(always ? 1 : 0);
    await expect(page.getByText('이 기록은 저장되지 않아요.')).toHaveCount(1);
    await expect(items(page)).toHaveCount(2);
    await expect(link(page, 0)).toHaveAccessibleName(/세 장 뽑기 저장되지 않는 질문/);
    await link(page, 1).click();
    await expect(cards(page).getByRole('heading', { name: '금전' })).toBeVisible();
    if (name.startsWith('더 새로운')) {
      expect(await page.evaluate((key) => localStorage.getItem(key), STORE_KEY)).toBe(NEWER);
    }
  });
}

test('기록이 없으면 브라우저에서는 홈 화면 추가를 권하고, 설치된 앱에서는 옮겨지지 않는다고만 알린다', async ({
  page,
  context,
}) => {
  const invitation = (tab: Page) => tab.getByText('홈 화면에 추가');
  const notMoved = (tab: Page) => tab.getByText('이 앱으로 옮겨지지 않아요.');
  await page.goto('./#/history');
  await expect(invitation(page)).toHaveCount(2);
  await expect(notMoved(page)).toHaveCount(0);

  const app = await context.newPage();
  await app.addInitScript(() => Object.assign(navigator, { standalone: true }));
  await app.goto('./#/history');
  await expect(notMoved(app)).toBeVisible();
  await expect(invitation(app)).toHaveCount(0);

  for (const tab of [page, app]) {
    await tab.getByRole('link', { name: '오늘의 카드 뽑기' }).click();
    await expect(button(tab, '카드 뽑기')).toBeVisible();
    await expect(heading(tab)).toBeFocused();
  }
  // 첫 화면도 같다.
  await expect(notMoved(app)).toBeVisible();
  await expect(invitation(app)).toHaveCount(0);
});
