import type { Locator, Page } from '@playwright/test';
import type { CardText, Content } from '../src/content/load.ts';
import type { DeckCard } from '../src/domain/deck.ts';
import type { StoreData } from '../src/storage/schema.ts';
import { expect, test } from './fixtures.ts';
import { button, deckCard, heading } from './locators.ts';
import { fixDeck } from './random.ts';

const QUESTION = '이직해도 될까요?';
const MAJOR = /\/major-[^/]+\.json$/;

const questionBox = (page: Page) => page.getByRole('textbox', { name: '질문' });
const deckOf = (page: Page) => page.getByRole('group', { name: '뒤집힌 카드 78장' });
const revealButton = (page: Page) => button(page, '이 세 장으로 보기');
const cards = (page: Page) => page.getByRole('article');

/** 덱의 카드 하나. place는 0부터 */
const card = (page: Page, place: number) => deckCard(page, place + 1);

const expectPicked = async (page: Page, place: number, position: string) => {
  await expect(card(page, place)).toHaveAccessibleName(
    `뒤집힌 카드 ${place + 1} / 78, ${position} 자리에 놓음`,
  );
  await expect(card(page, place)).toHaveAttribute('aria-pressed', 'true');
};

const expectNotPicked = async (page: Page, place: number) => {
  await expect(card(page, place)).toHaveAccessibleName(`뒤집힌 카드 ${place + 1} / 78`);
  await expect(card(page, place)).toHaveAttribute('aria-pressed', 'false');
};

/** 다음에 열 덱을 정하고, 해석 파일 하나만 기다리도록 메이저가 있는 자리를 앞에서부터 돌려준다. */
async function prepareDeck(page: Page) {
  const majorsOf = (deck: DeckCard[]) =>
    deck.flatMap(({ cardId }, place) => (cardId.startsWith('major-') ? [place] : []));
  const deck = await fixDeck(page, (each) => {
    const [first, second] = majorsOf(each);
    return each[first!]!.reversed && !each[second!]!.reversed;
  });
  return { deck, majors: majorsOf(deck) as [number, number, number, number] };
}

async function openDeck(page: Page, question = QUESTION) {
  await page.goto('./#/spread');
  const prepared = await prepareDeck(page);
  await questionBox(page).fill(question);
  await button(page, '카드 고르기').click();
  await expect(deckOf(page)).toBeVisible();
  return prepared;
}

const readReadings = (page: Page) =>
  page.evaluate(() => {
    const saved = localStorage.getItem('daliytaro:store');
    return saved === null ? [] : (JSON.parse(saved) as StoreData).readings;
  });
const readDraft = (page: Page) => page.evaluate(() => sessionStorage.getItem('daliytaro:draft'));

/** 카드에 걸린 회전의 [늦춤, 길이]. 끝난 뒤에도 남아 있어 언제 물어도 같다. */
const turns = (page: Page) =>
  page.evaluate(() =>
    document
      .getAnimations()
      .filter((each) => each instanceof CSSAnimation && each.animationName.includes('turn'))
      .map((each) => each.effect!.getTiming())
      .map(({ delay, duration }) => [delay, duration]),
  );

test('빈 질문은 까닭을 알리며 넘어가지 않고, 201자째는 입력되지 않는다', async ({ page }) => {
  await page.goto('./#/spread');
  await expect(questionBox(page)).toHaveAccessibleDescription(/^200자까지 적을 수 있어요/);
  for (const blank of ['', ' \n ']) {
    await questionBox(page).fill(blank);
    await expect(questionBox(page)).toHaveAttribute('aria-invalid', 'false');
    await button(page, '카드 고르기').click();
    await expect(page.getByText('질문을 적어야 카드를 고를 수 있어요.')).toBeVisible();
    await expect(questionBox(page)).toHaveAccessibleDescription(/^질문을 적어야 카드를/);
    await expect(questionBox(page)).toHaveAttribute('aria-invalid', 'true');
    await expect(questionBox(page)).toBeFocused();
  }
  await expect(deckOf(page)).toHaveCount(0);

  await questionBox(page).fill('가'.repeat(199));
  await expect(page.getByText('질문을 적어야 카드를 고를 수 있어요.')).toHaveCount(0);
  await page.keyboard.insertText('나');
  await page.keyboard.insertText('다');
  await expect(questionBox(page)).toHaveValue('가'.repeat(199) + '나');
  // 고르기 전에 다른 화면에 다녀와도 적던 질문이 남아 있다.
  await page.getByRole('link', { name: '도감' }).click();
  await expect(heading(page)).toHaveText('카드 도감');
  await page.getByRole('link', { name: '세 장' }).click();
  await expect(questionBox(page)).toHaveValue('가'.repeat(199) + '나');
  await button(page, '카드 고르기').click();
  await expect(deckOf(page)).toBeVisible();
  await expect(heading(page)).toBeFocused();
});

test('고른 순서대로 놓이고, 다시 누르면 빠져 다음 카드가 가장 앞의 빈자리에 들어간다', async ({
  page,
}) => {
  await openDeck(page);
  await expect(deckOf(page).getByRole('button')).toHaveCount(78);
  await expect(page.getByText('빈자리')).toHaveCount(3);
  await expect(revealButton(page)).toBeDisabled();
  await expect(revealButton(page)).toHaveAccessibleDescription('세 장을 고르면 볼 수 있어요.');

  await card(page, 1).click();
  await expectPicked(page, 1, '과거');
  await expect(page.getByRole('status')).toHaveText('두 장 더 고르면 볼 수 있어요.');
  await card(page, 40).click();
  await expectPicked(page, 40, '현재');
  await card(page, 77).click();
  await expectPicked(page, 77, '미래');
  await expect(revealButton(page)).toBeEnabled();

  // 자리가 다 찼으면 다른 카드는 놓이지 않는다. 키로 눌러 Playwright가 쓸 수 있을 때까지 기다리지 않게 한다.
  await expect(card(page, 5)).toHaveAttribute('aria-disabled', 'true');
  await card(page, 5).press('Enter');
  await expectNotPicked(page, 5);

  await card(page, 40).click();
  await expectNotPicked(page, 40);
  await expect(revealButton(page)).toBeDisabled();
  // 위에 붙어 있는 자리를 눌러도 빠지고, 초점은 덱으로 돌아간 카드가 받는다.
  await button(page, '과거 빼기').click();
  await expectNotPicked(page, 1);
  await expect(card(page, 1)).toBeFocused();
  await expectPicked(page, 77, '미래');
  await expect(page.getByRole('status')).toHaveText('두 장 더 고르면 볼 수 있어요.');

  await card(page, 5).click();
  await expectPicked(page, 5, '과거');
  await card(page, 1).click();
  await expectPicked(page, 1, '현재');
  await expect(revealButton(page)).toBeEnabled();
  expect(await readReadings(page)).toEqual([]);
});

test('세 장을 고르고 누르면 기록 한 건이 저장되고, 새로고침해도 같은 결과가 나온다', async ({
  page,
}) => {
  const response = page.waitForResponse(MAJOR);
  const { deck, majors } = await openDeck(page);
  const places = majors.slice(0, 3);
  for (const place of places) await card(page, place).click();
  await revealButton(page).click();

  await expect(page).toHaveURL(/#\/reading\/[0-9a-f]{32}$/);
  await expect(heading(page)).toHaveText('카드 풀이');
  await expect(heading(page)).toBeFocused();
  const [reading, ...others] = await readReadings(page);
  expect(others).toEqual([]);
  const drawn = places.map((place, index) => ({
    ...deck[place]!,
    position: (['past', 'present', 'future'] as const)[index]!,
  }));
  expect(reading).toMatchObject({ kind: 'three-card', question: QUESTION, cards: drawn });
  expect(page.url()).toContain(reading!.id);
  expect(new Set(drawn.map(({ cardId }) => cardId)).size).toBe(3);

  const content = (await (await response).json()) as Content;
  const expectResult = async () => {
    await expect(page.getByText(QUESTION)).toBeVisible();
    await expect(cards(page)).toHaveCount(3);
    for (const [topic, label] of [
      ['love', '연애'],
      ['work', '일'],
      ['money', '금전'],
    ] as const) {
      await page.getByRole('radio', { name: label, exact: true }).check();
      for (const [index, { cardId, reversed, position }] of drawn.entries()) {
        const text = (content[cardId] as CardText)[reversed ? 'reversed' : 'upright'];
        const shown = cards(page).nth(index);
        await expect(shown).toContainText(['과거', '현재', '미래'][index]!);
        await expect(shown).toContainText(text.positions[position]);
        await expect(shown).toContainText(text.general);
        await expect(shown).toContainText(text.topics[topic]);
      }
    }
  };
  await expectResult();
  await page.reload();
  await expectResult();
  expect(await readReadings(page)).toHaveLength(1);
});

for (const canSave of [true, false]) {
  const outcome = canSave ? '저장한' : '저장하지 못한';
  test(`새로고침해도 이어서 고를 수 있고, 결과를 ${outcome} 뒤에는 초안이 남지 않는다`, async ({
    page,
  }) => {
    if (!canSave) {
      await page.addInitScript(() => {
        const setItem = Storage.prototype.setItem;
        Storage.prototype.setItem = function (this: Storage, key, value) {
          if (this === localStorage) throw new DOMException('용량 초과', 'QuotaExceededError');
          setItem.call(this, key, value);
        };
      });
    }
    const { majors } = await openDeck(page);
    const [first, second, third] = majors;
    await card(page, first).click();
    await card(page, second).click();
    await page.reload();
    await expect(page.getByText(QUESTION)).toBeVisible();
    await expectPicked(page, first, '과거');
    await expectPicked(page, second, '현재');
    await card(page, third).click();
    await expectPicked(page, third, '미래');
    await revealButton(page).click();
    await expect(cards(page)).toHaveCount(3);
    expect(await readDraft(page)).toBeNull();

    const warning = page.getByText(
      '이 기기에 저장하지 못했어요. 새로고침하거나 창을 닫으면 이 결과가 사라져요.',
    );
    await expect(warning).toHaveCount(canSave ? 0 : 1);
    await page.goBack();
    await expect(questionBox(page)).toHaveValue('');
    await expect(deckOf(page)).toHaveCount(0);
    // 저장하지 못했어도 이 탭에서는 다시 볼 수 있다.
    await page.goForward();
    await expect(cards(page)).toHaveCount(3);
    expect(await readReadings(page)).toHaveLength(canSave ? 1 : 0);
  });
}

test('키보드만으로 질문부터 결과까지 마친다', async ({ page }) => {
  await page.goto('./#/spread');
  const { majors } = await prepareDeck(page);
  /** Tab만 눌러 간다. 거쳐 간 자리의 수를 돌려준다. */
  const tabTo = async (target: Locator) => {
    for (let count = 1; count <= 12; count++) {
      await page.keyboard.press('Tab');
      if (await target.evaluate((element) => element === document.activeElement)) return count;
    }
    throw new Error('Tab으로 갈 수 없습니다.');
  };
  await tabTo(questionBox(page));
  await page.keyboard.type('will it work?');
  await tabTo(button(page, '카드 고르기'));
  await page.keyboard.press('Enter');
  await expect(heading(page)).toBeFocused();

  await tabTo(card(page, 0));
  for (const [key, place] of [
    ['ArrowRight', 1],
    ['ArrowDown', 27],
    ['ArrowLeft', 26],
    ['ArrowLeft', 25],
    ['ArrowUp', 25],
    ['End', 77],
    ['ArrowRight', 77],
    ['ArrowDown', 77],
    ['ArrowUp', 51],
    ['Home', 0],
    ['ArrowLeft', 0],
  ] as const) {
    await page.keyboard.press(key);
    await expect(card(page, place)).toBeFocused();
    await expect(card(page, place)).toBeInViewport({ ratio: 1 });
  }

  let current = 0;
  for (const [index, place] of majors.slice(0, 3).entries()) {
    for (; current < place; current++) await page.keyboard.press('ArrowRight');
    await page.keyboard.press(index === 1 ? 'Space' : 'Enter');
    await expectPicked(page, place, ['과거', '현재', '미래'][index]!);
  }
  // 덱에서 Tab은 한 장에만 멈추므로 다음은 바로 결과 버튼이다.
  expect(await tabTo(revealButton(page))).toBe(1);
  await page.keyboard.press('Enter');
  await expect(heading(page)).toHaveText('카드 풀이');
  await expect(heading(page)).toBeFocused();
  await expect(cards(page)).toHaveCount(3);
  await expect(page.getByText('will it work?')).toBeVisible();
});

test('질문에 넣은 HTML은 글자 그대로 보인다', async ({ page }) => {
  const question = `<img src=x onerror="document.title='열림'">`;
  const { majors } = await openDeck(page, question);
  await expect(page.getByText(question)).toBeVisible();
  for (const place of majors.slice(0, 3)) await card(page, place).click();
  await revealButton(page).click();
  await expect(cards(page)).toHaveCount(3);
  await expect(page.getByText(question)).toBeVisible();
  await expect(page.locator('img[src="x"]')).toHaveCount(0);
  await expect(page).toHaveTitle('카드 풀이 - daliyTaro');
});

test('처음부터를 누르면 질문과 고른 카드가 지워지고, 새로고침해도 되살아나지 않는다', async ({
  page,
}) => {
  await openDeck(page);
  await card(page, 3).click();
  await card(page, 4).click();
  await button(page, '처음부터').click();
  await expect(questionBox(page)).toHaveValue('');
  await expect(heading(page)).toBeFocused();
  expect(await readDraft(page)).toBeNull();
  await page.reload();
  await expect(questionBox(page)).toHaveValue('');

  await questionBox(page).fill('다른 질문');
  await button(page, '카드 고르기').click();
  await expect(page.getByText('빈자리')).toHaveCount(3);
  expect(await readReadings(page)).toEqual([]);
});

test('방금 만든 결과만 과거부터 180ms 간격으로 뒤집고 읽어 준다', async ({ page }) => {
  const { majors } = await openDeck(page);
  for (const place of majors.slice(0, 3)) await card(page, place).click();
  await revealButton(page).click();
  await expect(cards(page)).toHaveCount(3);
  expect(await turns(page)).toEqual([
    [0, 520],
    [180, 520],
    [360, 520],
  ]);
  const announcement = page.locator('[aria-live="polite"]');
  await expect(announcement).toHaveText(
    /^과거는 .+, 역방향\. 현재는 .+, 정방향\. 미래는 .+, (정|역)방향$/,
  );

  await page.goBack();
  await expect(questionBox(page)).toBeVisible();
  await page.goForward();
  await expect(cards(page)).toHaveCount(3);
  expect(await turns(page)).toEqual([]);
  await expect(announcement).toHaveText('');

  await page.reload();
  await expect(cards(page)).toHaveCount(3);
  expect(await turns(page)).toEqual([]);
});

test('덱만 가로로 스크롤되고, 카드마다 44px 이상 보이며, 고르는 동안 자리가 화면에 있다', async ({
  page,
}) => {
  await openDeck(page);
  const lefts = await deckOf(page).evaluate((deck) =>
    [...deck.children].map((each) => each.getBoundingClientRect().left),
  );
  const steps = lefts.slice(1).map((left, index) => left - lefts[index]!);
  // 줄이 바뀌는 자리는 왼쪽으로 돌아가므로 뺀다.
  expect(Math.min(...steps.filter((step) => step > 0))).toBeGreaterThanOrEqual(44);

  const seats = page.getByRole('list', { name: '카드를 놓을 자리' });
  for (const place of [0, 38, 77]) {
    await card(page, place).click();
    await expect(seats).toBeInViewport({ ratio: 1 });
  }

  const overflow = (target: Locator) =>
    target.evaluate((element) => element.scrollWidth - element.clientWidth);
  for (const width of [320, 360, 768, 1280]) {
    await page.setViewportSize({ width, height: 740 });
    expect(await overflow(page.locator('html'))).toBe(0);
    expect((await overflow(deckOf(page))) > 0).toBe(width < 1280);
  }
});
