import type { Page } from '@playwright/test';
import type { CardText, Content } from '../src/content/load.ts';
import type { Reading } from '../src/domain/reading.ts';
import { expect, test } from './fixtures.ts';
import { heading } from './locators.ts';
import { documentWith, openWith, STORE_KEY } from './storage.ts';

// 해석 파일 하나만 기다리거나 막도록 메이저 카드만 쓴다.
const THREE: Reading = {
  id: 'three',
  kind: 'three-card',
  createdAt: '2026-12-25T03:00:00.000Z',
  dateKey: '2026-12-25',
  question: '이직해도 될까요?',
  cards: [
    { cardId: 'major-10', reversed: false, position: 'past' },
    { cardId: 'major-00', reversed: true, position: 'present' },
    { cardId: 'major-17', reversed: false, position: 'future' },
  ],
  providerId: 'builtin',
};
const DAILY: Reading = {
  id: 'daily',
  kind: 'daily',
  createdAt: '2026-12-24T03:00:00.000Z',
  dateKey: '2026-12-24',
  question: null,
  cards: [{ cardId: 'major-12', reversed: true, position: null }],
  providerId: 'builtin',
};
const MAJOR = /\/major-[^/]+\.json$/;

/** 기록 하나가 저장된 앱에서 화면 하나를 새로 연다. */
const open = (page: Page, reading: Reading, hash: string) =>
  openWith(page, { [STORE_KEY]: documentWith({ readings: [reading] }) }, hash);

const orientationOf = (content: Content, { cardId, reversed }: Reading['cards'][number]) =>
  (content[cardId] as CardText)[reversed ? 'reversed' : 'upright'];

test('3카드 기록을 열면 질문, 카드마다 자리 문장과 전반, 고른 주제가 나온다', async ({ page }) => {
  const response = page.waitForResponse(MAJOR);
  await open(page, THREE, '#/reading/three');
  // 원문은 배포된 파일에서 읽는다. 원문 파일과 화면이 같은지는 builtin.test.ts가 본다.
  const content = (await (await response).json()) as Content;

  await expect(page.getByText('이직해도 될까요?')).toBeVisible();
  const cards = page.getByRole('article');
  await expect(cards).toHaveCount(3);
  const expectTopic = async (topic: 'love' | 'money') => {
    for (const [index, card] of THREE.cards.entries()) {
      const text = orientationOf(content, card);
      await expect(cards.nth(index)).toContainText(text.positions[card.position!]);
      await expect(cards.nth(index)).toContainText(text.general);
      await expect(cards.nth(index)).toContainText(text.topics[topic]);
    }
  };
  await expectTopic('love');
  await expect(cards.nth(1).getByRole('img', { name: '바보, 역방향' })).toBeVisible();
  await expect(cards.nth(1).getByText('역방향', { exact: true })).toBeVisible();

  await page.getByRole('radio', { name: '금전' }).check();
  await expectTopic('money');

  await page.reload();
  await expectTopic('love');
});

test('오늘의 카드 기록을 열면 전반, 연애, 일, 금전이 모두 나온다', async ({ page }) => {
  const response = page.waitForResponse(MAJOR);
  await open(page, DAILY, '#/reading/daily');
  const { general, topics } = orientationOf(
    (await (await response).json()) as Content,
    DAILY.cards[0]!,
  );
  const card = page.getByRole('article');
  for (const text of [general, topics.love, topics.work, topics.money]) {
    await expect(card).toContainText(text);
  }
});

test('해석 파일을 받지 못하면 다시 시도할 수 있고, 연결이 돌아온 뒤 누르면 풀이가 나온다', async ({
  page,
  allowError,
}) => {
  allowError(/^Failed to load resource: net::ERR_INTERNET_DISCONNECTED$/);
  await page.route(MAJOR, (route) => route.abort('internetdisconnected'));
  await open(page, THREE, '#/reading/three');

  await expect(page.getByRole('alert')).toContainText('풀이를 불러오지 못했어요');
  await expect(page.getByRole('img', { name: '운명의 수레바퀴' })).toBeVisible();
  await page.getByRole('button', { name: '다시 시도' }).click();
  // 누른 버튼이 사라지므로 초점을 제목에 둔다.
  await expect(heading(page)).toBeFocused();
  await expect(page.getByRole('alert')).toBeVisible();

  await page.unroute(MAJOR);
  await page.getByRole('button', { name: '다시 시도' }).click();
  await expect(page.getByRole('radiogroup', { name: '주제' })).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test('해석 파일이 사라졌으면 새로고침을 권하고, 누르면 앱을 새로 연다', async ({
  page,
  allowError,
}) => {
  allowError(/^Failed to load resource: the server responded with a status of 404/);
  await page.route(MAJOR, (route) => route.fulfill({ status: 404 }));
  await open(page, DAILY, '#/reading/daily');
  const button = page.getByRole('button', { name: '새로고침' });
  await expect(button).toBeVisible();

  await page.unroute(MAJOR);
  await button.click();
  await expect(page.getByRole('heading', { name: '금전' })).toBeVisible();
});

test('없는 기록과 지운 기록은 안내와 기록 화면 링크를 보여 준다', async ({ page, context }) => {
  const missing = page.getByText('이 기록을 찾을 수 없어요');
  await open(page, THREE, '#/reading/no-such-id');
  await expect(missing).toBeVisible();

  await page.goto('./#/reading/three');
  await expect(page.getByRole('article')).toHaveCount(3);
  // 다른 탭에서 지우면 열려 있던 화면도 바뀐다.
  const otherTab = await context.newPage();
  await openWith(otherTab, { [STORE_KEY]: documentWith({}) });
  await expect(missing).toBeVisible();
  await page.reload();
  await expect(missing).toBeVisible();

  await page.getByRole('link', { name: '기록으로 가기' }).click();
  await expect(heading(page)).toHaveText('리딩 기록');
  await expect(heading(page)).toBeFocused();
});
